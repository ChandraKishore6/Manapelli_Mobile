import React, { useState, useEffect } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '../lib/supabase';
import { notifySupportTicketAlert } from '../lib/otp-service';

export const SUPPORT_CATEGORIES = [
  { key: 'approval', label: 'Account Activation & Verification' },
  { key: 'profile', label: 'Profile / Photos Edit' },
  { key: 'matching', label: 'Matchmaking & Searches' },
  { key: 'bug', label: 'Technical Issue / Bug Report' },
  { key: 'other', label: 'Other / General Inquiry' },
] as const;

export const SUPPORT_FAQS = [
  {
    q: 'How does my profile get verified and approved?',
    a: 'ManaPelli works with trusted, independent local marriage bureaus. When you register, you select a local bureau. The administrator of that bureau manually reviews, verifies, and approves your profile before you can interact with other users on the platform.',
  },
  {
    q: 'Why is my registration taking time to get approved?',
    a: 'Verifications are done manually by bureau admins to ensure safety and authenticity. This process usually takes 24 to 48 hours. If you need urgent approval, contact your selected bureau administrator directly.',
  },
  {
    q: 'Can other users see my photos and biodata?',
    a: 'Your photos and personal details are only visible to approved, signed-in members of ManaPelli who match your community and bureau preferences. General visitors cannot search or view your photos.',
  },
  {
    q: 'Will my profile be shared with other marriage bureaus?',
    a: 'By default, partner bureau sharing is enabled so compatible families across ManaPelli bureaus can discover your profile. You can disable or re-enable it anytime from My Profile.',
  },
  {
    q: 'How do I request deletion of my account or data?',
    a: 'You can delete your account directly from My Profile settings inside the app. Alternatively, submit a ticket here or email support@manapelli.in and our team will delete it within 24 hours.',
  },
];

interface SupportContentProps {
  prefilledName?: string;
  prefilledEmail?: string;
  prefilledPhone?: string;
  onSubmitted?: () => void;
  resetSignal?: number;
}

export function SupportPortalContent({
  prefilledName = '',
  prefilledEmail = '',
  prefilledPhone = '',
  onSubmitted,
  resetSignal = 0,
}: SupportContentProps) {
  const [tab, setTab] = useState<'ticket' | 'faqs'>('ticket');
  const [name, setName] = useState(prefilledName);
  const [email, setEmail] = useState(prefilledEmail);
  const [phone, setPhone] = useState(prefilledPhone);
  const [category, setCategory] = useState<string>('approval');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [lastSubmitAt, setLastSubmitAt] = useState(0);

  // Full reset only when modal is explicitly reopened (resetSignal changes)
  useEffect(() => {
    if (resetSignal > 0) {
      setTab('ticket');
      setName(prefilledName);
      setEmail(prefilledEmail);
      setPhone(prefilledPhone);
      setCategory('approval');
      setMessage('');
      setSubmitted(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetSignal]);

  // Fill empty fields as profile loads asynchronously without wiping user input
  useEffect(() => {
    if (prefilledName) setName((prev) => prev || prefilledName);
  }, [prefilledName]);
  useEffect(() => {
    if (prefilledEmail) setEmail((prev) => prev || prefilledEmail);
  }, [prefilledEmail]);
  useEffect(() => {
    if (prefilledPhone) setPhone((prev) => prev || prefilledPhone);
  }, [prefilledPhone]);

  const handleSubmit = async () => {

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    const cleanPhone = phone.trim();
    const cleanMessage = message.trim();

    if (!cleanName || !cleanEmail || !cleanMessage) {
      Alert.alert('Required Fields', 'Please fill in Name, Email, and Message.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      Alert.alert('Invalid Email', 'Please enter a valid email address.');
      return;
    }
    if (cleanMessage.length < 10) {
      Alert.alert('More Detail Needed', 'Please describe your query in at least 10 characters.');
      return;
    }
    if (Date.now() - lastSubmitAt < 15_000) {
      Alert.alert('Please Wait', 'You just submitted a ticket. Please wait a moment before sending another.');
      return;
    }

    const subjectLabel =
      SUPPORT_CATEGORIES.find((c) => c.key === category)?.label || 'General Inquiry';

    setLoading(true);
    try {
      const { error } = await supabase.from('support_tickets').insert({
        name: cleanName.slice(0, 120),
        email: cleanEmail.slice(0, 160),
        phone: cleanPhone ? cleanPhone.slice(0, 30) : null,
        subject: subjectLabel,
        message: cleanMessage.slice(0, 2000),
        status: 'pending',
      });

      if (error) {
        Alert.alert('Error', `Failed to submit ticket: ${error.message}`);
      } else {
        setLastSubmitAt(Date.now());
        notifySupportTicketAlert({
          name: cleanName,
          email: cleanEmail,
          phone: cleanPhone || null,
          subject: subjectLabel,
          message: cleanMessage,
        });
        setSubmitted(true);
        setMessage('');
        onSubmitted?.();
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      {/* Tabs */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'ticket' && styles.tabBtnActive]}
          onPress={() => setTab('ticket')}
        >
          <Text style={[styles.tabText, tab === 'ticket' && styles.tabTextActive]}>
            Submit Ticket
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, tab === 'faqs' && styles.tabBtnActive]}
          onPress={() => setTab('faqs')}
        >
          <Text style={[styles.tabText, tab === 'faqs' && styles.tabTextActive]}>
            FAQs & Contact
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {tab === 'faqs' ? (
          <View style={{ gap: 12 }}>
            <TouchableOpacity
              style={styles.emailCard}
              onPress={() =>
                Linking.openURL('mailto:support@manapelli.in').catch(() =>
                  Alert.alert('Email Support', 'Please write to us at support@manapelli.in'),
                )
              }
              activeOpacity={0.85}
            >
              <Text style={styles.emailIcon}>✉️</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.emailTitle}>Email Support</Text>
                <Text style={styles.emailSub}>We respond within 24 hours</Text>
                <Text style={styles.emailAddress}>support@manapelli.in</Text>
              </View>
            </TouchableOpacity>

            <Text style={styles.faqHeading}>Frequently Asked Questions</Text>
            {SUPPORT_FAQS.map((faq, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <TouchableOpacity
                  key={faq.q}
                  style={styles.faqCard}
                  onPress={() => setOpenFaqIdx(isOpen ? null : idx)}
                  activeOpacity={0.85}
                >
                  <View style={styles.faqHeader}>
                    <Text style={styles.faqQ}>{faq.q}</Text>
                    <Text style={styles.faqToggle}>{isOpen ? '−' : '+'}</Text>
                  </View>
                  {isOpen && <Text style={styles.faqA}>{faq.a}</Text>}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : submitted ? (
          <View style={styles.successBox}>
            <Text style={styles.successIcon}>✅</Text>
            <Text style={styles.successTitle}>Ticket Submitted!</Text>
            <Text style={styles.successSub}>
              Thank you! Our support team or your bureau administrator will reach out to you shortly.
            </Text>
            <TouchableOpacity
              style={styles.outlineBtn}
              onPress={() => setSubmitted(false)}
            >
              <Text style={styles.outlineBtnText}>Submit Another Query</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View>
            <Text style={styles.helperText}>
              Have a question or facing an issue? Send us a message and our team will reply as soon as possible.
            </Text>

            <Text style={styles.label}>Your Name *</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder="Enter your name"
              placeholderTextColor="#999"
            />

            <Text style={styles.label}>Email Address *</Text>
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="Enter your email address"
              placeholderTextColor="#999"
              keyboardType="email-address"
              autoCapitalize="none"
            />

            <Text style={styles.label}>Phone Number (Optional)</Text>
            <TextInput
              style={styles.input}
              value={phone}
              onChangeText={setPhone}
              placeholder="+91 XXXXX XXXXX"
              placeholderTextColor="#999"
              keyboardType="phone-pad"
            />

            <Text style={styles.label}>What do you need help with? *</Text>
            <View style={styles.chipWrap}>
              {SUPPORT_CATEGORIES.map((c) => {
                const active = category === c.key;
                return (
                  <TouchableOpacity
                    key={c.key}
                    style={[styles.catChip, active && styles.catChipActive]}
                    onPress={() => setCategory(c.key)}
                  >
                    <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                      {c.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.label}>Message *</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              value={message}
              onChangeText={setMessage}
              placeholder="Describe your issue or question in detail..."
              placeholderTextColor="#999"
              multiline
              numberOfLines={5}
            />

            <TouchableOpacity
              style={[styles.submitButton, loading && { opacity: 0.7 }]}
              onPress={handleSubmit}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitButtonText}>Submit Support Request</Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

interface SupportModalProps {
  visible: boolean;
  onClose: () => void;
  prefilledName?: string;
  prefilledEmail?: string;
  prefilledPhone?: string;
}

export function SupportModal({
  visible,
  onClose,
  prefilledName = '',
  prefilledEmail = '',
  prefilledPhone = '',
}: SupportModalProps) {
  const [resetSignal, setResetSignal] = useState(0);
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const sheetBodyHeight = Math.min(540, Math.max(360, Math.round(windowHeight * 0.68)));

  useEffect(() => {
    if (visible) {
      setResetSignal((n) => n + 1);
    }
  }, [visible]);

  return (
    <Modal
      animationType="slide"
      transparent
      visible={visible}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.keyboardContainer}
        >
          <View style={[styles.modalContent, { paddingBottom: Math.max(insets.bottom + 12, 20) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Help & Support</Text>
              <TouchableOpacity
                onPress={onClose}
                style={styles.closeButton}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={styles.closeButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={{ height: sheetBodyHeight, flexShrink: 1 }}>
              <SupportPortalContent
                prefilledName={prefilledName}
                prefilledEmail={prefilledEmail}
                prefilledPhone={prefilledPhone}
                resetSignal={resetSignal}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  keyboardContainer: {
    width: '100%',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
    maxHeight: '92%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
    paddingBottom: 12,
  },
  modalTitle: {
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
    fontSize: 21,
    fontWeight: '700',
    color: '#2C1B1F',
  },
  closeButton: {
    padding: 4,
  },
  closeButtonText: {
    fontSize: 20,
    color: '#998E90',
    fontWeight: 'bold',
  },
  tabRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: '#8B1E3F',
    borderColor: '#8B1E3F',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#5E4F52',
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  scrollContent: {
    paddingBottom: 32,
  },
  helperText: {
    fontSize: 13,
    color: '#706064',
    lineHeight: 18,
    marginBottom: 10,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2C1B1F',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    backgroundColor: '#FAF5EE',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    color: '#1a1a1a',
  },
  textArea: {
    height: 100,
    textAlignVertical: 'top',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
  },
  catChipActive: {
    backgroundColor: '#FFF0F3',
    borderColor: '#8B1E3F',
  },
  catChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#5E4F52',
  },
  catChipTextActive: {
    color: '#8B1E3F',
    fontWeight: '700',
  },
  submitButton: {
    height: 48,
    backgroundColor: '#8B1E3F',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  emailCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF0F3',
    borderWidth: 1,
    borderColor: '#F3D5DC',
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  emailIcon: { fontSize: 24 },
  emailTitle: { fontSize: 14, fontWeight: '700', color: '#2D1A1E' },
  emailSub: { fontSize: 12, color: '#6F6164', marginTop: 1 },
  emailAddress: { fontSize: 13, fontWeight: '700', color: '#8B1E3F', marginTop: 3, textDecorationLine: 'underline' },
  faqHeading: { fontSize: 14, fontWeight: '700', color: '#2D1A1E', marginTop: 4 },
  faqCard: {
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  faqHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  faqQ: { flex: 1, fontSize: 13, fontWeight: '700', color: '#2D1A1E' },
  faqToggle: { fontSize: 18, fontWeight: '700', color: '#8B1E3F', lineHeight: 18 },
  faqA: { fontSize: 13, color: '#5E4F52', lineHeight: 19 },
  successBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  successIcon: { fontSize: 34 },
  successTitle: { fontSize: 18, fontWeight: '700', color: '#065F46' },
  successSub: { fontSize: 13, color: '#047857', textAlign: 'center', lineHeight: 19 },
  outlineBtn: {
    marginTop: 8,
    borderWidth: 1.5,
    borderColor: '#047857',
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  outlineBtnText: { fontSize: 13, fontWeight: '700', color: '#047857' },
});
