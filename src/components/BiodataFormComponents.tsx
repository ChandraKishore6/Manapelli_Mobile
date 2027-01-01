import React, { useState } from 'react';
import {
  Platform,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import {
  BLOOD_GROUP_OPTIONS,
  COMPLEXION_OPTIONS,
  DIET_OPTIONS,
  FAMILY_STATUS_OPTIONS,
  FAMILY_VALUES_OPTIONS,
  MANGLIK_OPTIONS,
  MARITAL_STATUS_OPTIONS,
  RELIGION_OPTIONS,
  SIBLING_COUNT_CHOICES,
  SIBLING_GENDER_OPTIONS,
  SIBLING_MARITAL_STATUS_OPTIONS,
  SIBLING_RELATION_OPTIONS,
  createEmptySibling,
  formatDateToDisplayTime,
  formatDisplayTime,
  parseTimeStringToDate,
  type ExtendedBiodataValues,
  type SiblingItem,
} from '../lib/profile-constants';
import { CityAutocompleteInput } from './CityAutocompleteInput';

interface OptionChipsFieldProps {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
  allowClear?: boolean;
}

export function OptionChipsField({
  label,
  options,
  value,
  onChange,
  allowClear = true,
}: OptionChipsFieldProps) {
  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.chipsWrap}>
        {options.map((opt) => {
          const active = value === opt;
          return (
            <TouchableOpacity
              key={opt}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => onChange(active && allowClear ? '' : opt)}
              activeOpacity={0.8}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

interface TimePickerFieldProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
}

export function TimePickerField({ label = 'Time of Birth', value, onChange }: TimePickerFieldProps) {
  const [show, setShow] = useState(false);

  return (
    <View style={styles.fieldGroup}>
      <Text style={styles.label}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TouchableOpacity
          style={[styles.input, { flex: 1, justifyContent: 'center' }]}
          onPress={() => setShow((prev) => !prev)}
          activeOpacity={0.8}
        >
          <Text style={{ fontSize: 14, color: value ? '#2C1B1F' : '#999' }}>
            {value ? `🕒 ${formatDisplayTime(value)}` : 'Tap to pick time (e.g. 10:30 AM)'}
          </Text>
        </TouchableOpacity>
        {!!value && (
          <TouchableOpacity
            onPress={() => onChange('')}
            style={styles.clearBtn}
            activeOpacity={0.8}
          >
            <Text style={styles.clearBtnText}>Clear</Text>
          </TouchableOpacity>
        )}
      </View>
      {show && (
        <View style={{ marginTop: 6 }}>
          <DateTimePicker
            value={parseTimeStringToDate(value)}
            mode="time"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            is24Hour={false}
            onChange={(event, selectedDate) => {
              if (Platform.OS !== 'ios') {
                setShow(false);
                if (event.type === 'set' && selectedDate) {
                  onChange(formatDateToDisplayTime(selectedDate));
                }
              } else if (selectedDate) {
                onChange(formatDateToDisplayTime(selectedDate));
              }
            }}
          />
          {Platform.OS === 'ios' && (
            <TouchableOpacity style={styles.doneTimeBtn} onPress={() => setShow(false)}>
              <Text style={styles.doneTimeBtnText}>Done</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  );
}

interface RichSiblingsEditorProps {
  siblings: SiblingItem[];
  onChange: (next: SiblingItem[]) => void;
}

export function RichSiblingsEditor({ siblings, onChange }: RichSiblingsEditorProps) {
  const addSibling = () => {
    onChange([...siblings, createEmptySibling()]);
  };

  const removeSibling = (idx: number) => {
    onChange(siblings.filter((_, i) => i !== idx));
  };

  const updateSibling = (idx: number, patch: Partial<SiblingItem>) => {
    onChange(siblings.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  return (
    <View style={styles.fieldGroup}>
      <View style={styles.siblingHeaderRow}>
        <Text style={styles.label}>Sibling Details ({siblings.length})</Text>
        <TouchableOpacity style={styles.addSiblingBtn} onPress={addSibling} activeOpacity={0.8}>
          <Text style={styles.addSiblingBtnText}>+ Add Sibling</Text>
        </TouchableOpacity>
      </View>

      {siblings.length === 0 ? (
        <Text style={styles.helperText}>No sibling cards added yet. Tap &ldquo;+ Add Sibling&rdquo; if applicable.</Text>
      ) : (
        siblings.map((sib, idx) => (
          <View key={idx} style={styles.siblingCard}>
            <View style={styles.siblingCardTop}>
              <Text style={styles.siblingCardTitle}>Sibling #{idx + 1}</Text>
              <TouchableOpacity onPress={() => removeSibling(idx)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Text style={styles.removeSiblingText}>Remove</Text>
              </TouchableOpacity>
            </View>

            {/* Gender */}
            <View style={styles.miniRow}>
              {SIBLING_GENDER_OPTIONS.map((g) => {
                const active = (sib.gender || 'brother') === g.value;
                return (
                  <TouchableOpacity
                    key={g.value}
                    style={[styles.miniChip, active && styles.miniChipActive]}
                    onPress={() => updateSibling(idx, { gender: g.value })}
                  >
                    <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                      {g.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {SIBLING_RELATION_OPTIONS.map((r) => {
                const active = (sib.relation || 'elder') === r.value;
                return (
                  <TouchableOpacity
                    key={r.value}
                    style={[styles.miniChip, active && styles.miniChipActive]}
                    onPress={() => updateSibling(idx, { relation: r.value })}
                  >
                    <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                      {r.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Marital Status */}
            <View style={[styles.miniRow, { marginTop: 6 }]}>
              {SIBLING_MARITAL_STATUS_OPTIONS.map((m) => {
                const active = (sib.marital_status || 'unmarried') === m.value;
                return (
                  <TouchableOpacity
                    key={m.value}
                    style={[styles.miniChip, active && styles.miniChipActive]}
                    onPress={() => updateSibling(idx, { marital_status: m.value })}
                  >
                    <Text style={[styles.miniChipText, active && styles.miniChipTextActive]}>
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TextInput
              style={[styles.input, { marginTop: 8 }]}
              placeholder="Name (optional)"
              placeholderTextColor="#999"
              value={sib.name || ''}
              onChangeText={(t) => updateSibling(idx, { name: t })}
            />
            <TextInput
              style={[styles.input, { marginTop: 8 }]}
              placeholder="Occupation / Studying (e.g. Software Engineer, Doctor)"
              placeholderTextColor="#999"
              value={sib.occupation || ''}
              onChangeText={(t) => updateSibling(idx, { occupation: t })}
            />
          </View>
        ))
      )}
    </View>
  );
}

interface ExtendedBiodataEditorProps {
  values: ExtendedBiodataValues;
  onChange: (patch: Partial<ExtendedBiodataValues>) => void;
  defaultShowAstrology?: boolean;
  includePersonalBirth?: boolean;
  includeEducationCareer?: boolean;
  includeFamily?: boolean;
  includeHoroscopeContactBio?: boolean;
}

/**
 * Reusable editor for education + all 21 extended biodata fields across
 * My Profile, Bureau Dashboard, and Master Admin Dashboard.
 */
export function ExtendedBiodataEditor({
  values,
  onChange,
  defaultShowAstrology = false,
  includePersonalBirth = true,
  includeEducationCareer = true,
  includeFamily = true,
  includeHoroscopeContactBio = true,
}: ExtendedBiodataEditorProps) {
  const hasAstrology = Boolean(
    values.religion || values.gotra || values.rashi || values.nakshatra || values.manglik,
  );
  const [showAstrology, setShowAstrology] = useState(defaultShowAstrology || hasAstrology);

  return (
    <View style={{ marginTop: 8 }}>
      {includePersonalBirth && (
        <View style={styles.sectionBox}>
          <Text style={styles.sectionHeading}>Personal & Birth Details</Text>
          <OptionChipsField
            label="Marital Status"
            options={MARITAL_STATUS_OPTIONS}
            value={values.marital_status}
            onChange={(v) => onChange({ marital_status: v })}
          />
          <OptionChipsField
            label="Complexion"
            options={COMPLEXION_OPTIONS}
            value={values.complexion}
            onChange={(v) => onChange({ complexion: v })}
          />
          <OptionChipsField
            label="Blood Group"
            options={BLOOD_GROUP_OPTIONS}
            value={values.blood_group}
            onChange={(v) => onChange({ blood_group: v })}
          />
          <OptionChipsField
            label="Dietary Preference"
            options={DIET_OPTIONS}
            value={values.diet}
            onChange={(v) => onChange({ diet: v })}
          />
          <TimePickerField
            label="Time of Birth"
            value={values.time_of_birth}
            onChange={(v) => onChange({ time_of_birth: v })}
          />
          <CityAutocompleteInput
            label="Place of Birth"
            value={values.place_of_birth}
            onChangeText={(v) => onChange({ place_of_birth: v })}
            placeholder="e.g. Hyderabad, Vijayawada, Bengaluru..."
          />
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Languages Known</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Telugu, English, Hindi"
              placeholderTextColor="#999"
              value={values.languages}
              onChangeText={(v) => onChange({ languages: v })}
            />
          </View>
        </View>
      )}

      {includeEducationCareer && (
        <View style={styles.sectionBox}>
          <Text style={styles.sectionHeading}>Education & Career</Text>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Highest Education</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. B.Tech / M.B.A / M.S."
              placeholderTextColor="#999"
              value={values.education}
              onChangeText={(v) => onChange({ education: v })}
            />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>College / University</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Osmania University / IIT"
              placeholderTextColor="#999"
              value={values.college}
              onChangeText={(v) => onChange({ college: v })}
            />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Employer / Company</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Google / Microsoft / TCS"
              placeholderTextColor="#999"
              value={values.employer}
              onChangeText={(v) => onChange({ employer: v })}
            />
          </View>
        </View>
      )}

      {includeFamily && (
        <View style={styles.sectionBox}>
          <Text style={styles.sectionHeading}>Extended Family Info</Text>
          <OptionChipsField
            label="Brothers"
            options={SIBLING_COUNT_CHOICES}
            value={values.brothers}
            onChange={(v) => onChange({ brothers: v })}
          />
          <OptionChipsField
            label="Sisters"
            options={SIBLING_COUNT_CHOICES}
            value={values.sisters}
            onChange={(v) => onChange({ sisters: v })}
          />
          <OptionChipsField
            label="Family Values"
            options={FAMILY_VALUES_OPTIONS}
            value={values.family_values}
            onChange={(v) => onChange({ family_values: v })}
          />
          <OptionChipsField
            label="Family Status"
            options={FAMILY_STATUS_OPTIONS}
            value={values.family_status}
            onChange={(v) => onChange({ family_status: v })}
          />
        </View>
      )}

      {includeHoroscopeContactBio && (
        <View style={styles.sectionBox}>
          <View style={styles.toggleHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sectionHeading}>Horoscope & Astrology</Text>
              <Text style={styles.helperText}>Optional kundali & astrological details</Text>
            </View>
            <Switch
              value={showAstrology}
              onValueChange={setShowAstrology}
              trackColor={{ false: '#DFD6CE', true: '#D9A7B3' }}
              thumbColor={showAstrology ? '#8B1E3F' : '#F4F3F4'}
            />
          </View>
          {showAstrology && (
            <View style={{ marginTop: 8 }}>
              <OptionChipsField
                label="Religion"
                options={RELIGION_OPTIONS}
                value={values.religion}
                onChange={(v) => onChange({ religion: v })}
              />
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Gotra / Gotram</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Kasyapa"
                  placeholderTextColor="#999"
                  value={values.gotra}
                  onChangeText={(v) => onChange({ gotra: v })}
                />
              </View>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Rashi (Zodiac)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Karka (Cancer)"
                  placeholderTextColor="#999"
                  value={values.rashi}
                  onChangeText={(v) => onChange({ rashi: v })}
                />
              </View>
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Nakshatra</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. Punarvasu"
                  placeholderTextColor="#999"
                  value={values.nakshatra}
                  onChangeText={(v) => onChange({ nakshatra: v })}
                />
              </View>
              <OptionChipsField
                label="Manglik Status"
                options={MANGLIK_OPTIONS}
                value={values.manglik}
                onChange={(v) => onChange({ manglik: v })}
              />
            </View>
          )}

          <Text style={[styles.sectionHeading, { marginTop: 14 }]}>Contact, Address & Bio</Text>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Contact Person</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. Father / Sri Venkat Rao"
              placeholderTextColor="#999"
              value={values.contact_person}
              onChangeText={(v) => onChange({ contact_person: v })}
            />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Residential Address</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              multiline
              placeholder="Candidate or family residential address..."
              placeholderTextColor="#999"
              value={values.address}
              onChangeText={(v) => onChange({ address: v })}
            />
          </View>
          <View style={styles.fieldGroup}>
            <Text style={styles.label}>About Me (Bio & Interests)</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              multiline
              placeholder="Personality, lifestyle, passions, or hobbies..."
              placeholderTextColor="#999"
              value={values.about_me}
              onChangeText={(v) => onChange({ about_me: v })}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  sectionBox: {
    borderTopWidth: 1,
    borderTopColor: '#EFEAE2',
    paddingTop: 14,
    marginTop: 10,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '700',
    color: '#8B1E3F',
    marginBottom: 8,
  },
  fieldGroup: {
    marginBottom: 12,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#5E4F52',
    marginBottom: 6,
  },
  helperText: {
    fontSize: 12,
    color: '#8C7A7E',
  },
  input: {
    height: 44,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5DCD0',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#2C1B1F',
  },
  textArea: {
    height: 82,
    textAlignVertical: 'top',
    paddingTop: 10,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E0D5C8',
    backgroundColor: '#FAF7F2',
  },
  chipActive: {
    borderColor: '#8B1E3F',
    backgroundColor: '#8B1E3F',
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#5E4F52',
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  clearBtn: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5DCD0',
    justifyContent: 'center',
    backgroundColor: '#FAF7F2',
  },
  clearBtnText: {
    fontSize: 12,
    color: '#8B1E3F',
    fontWeight: '600',
  },
  doneTimeBtn: {
    alignSelf: 'flex-end',
    backgroundColor: '#8B1E3F',
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderRadius: 8,
    marginTop: 4,
  },
  doneTimeBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  toggleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  siblingHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  addSiblingBtn: {
    backgroundColor: '#8B1E3F',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  addSiblingBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  siblingCard: {
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E8DED3',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  siblingCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  siblingCardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#2C1B1F',
  },
  removeSiblingText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#B23B3B',
  },
  miniRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  miniChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DFD5C8',
    backgroundColor: '#FFFFFF',
  },
  miniChipActive: {
    backgroundColor: '#8B1E3F',
    borderColor: '#8B1E3F',
  },
  miniChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#5E4F52',
  },
  miniChipTextActive: {
    color: '#FFFFFF',
  },
});
