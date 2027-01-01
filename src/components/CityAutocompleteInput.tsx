import React, { useEffect, useState, useRef } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CityResult, searchCities } from '../lib/city-search';

interface CityAutocompleteInputProps {
  label?: string;
  placeholder?: string;
  value: string;
  onChangeText: (text: string) => void;
  style?: any;
}

export function CityAutocompleteInput({
  label,
  placeholder = 'Type city name...',
  value,
  onChangeText,
  style,
}: CityAutocompleteInputProps) {
  const [suggestions, setSuggestions] = useState<CityResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const isSelectedRef = useRef(false);
  const hasTypedRef = useRef(false);
  const debounceTimer = useRef<any>(null);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, []);

  const handleTextChange = (text: string) => {
    isSelectedRef.current = false;
    hasTypedRef.current = true;
    setSearchError(false);
    onChangeText(text);
  };

  useEffect(() => {
    // Only search after the user actually types (do not pop dropdown on Edit-mode prefill)
    if (!hasTypedRef.current || isSelectedRef.current) {
      setSuggestions([]);
      setShowDropdown(false);
      setSearchError(false);
      return;
    }

    if (!value || value.trim().length < 2) {
      setSuggestions([]);
      setShowDropdown(false);
      setSearchError(false);
      return;
    }

    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
    }

    debounceTimer.current = setTimeout(async () => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      setSearchError(false);
      try {
        const results = await searchCities(value);
        if (!mountedRef.current || seq !== requestSeqRef.current || isSelectedRef.current) return;
        setSuggestions(results);
        setShowDropdown(results.length > 0);
      } catch (err) {
        if (!mountedRef.current || seq !== requestSeqRef.current) return;
        console.error('Error fetching city suggestions:', err);
        setSearchError(true);
      } finally {
        if (mountedRef.current && seq === requestSeqRef.current) {
          setLoading(false);
        }
      }
    }, 300);

    return () => {
      if (debounceTimer.current) clearTimeout(debounceTimer.current);
    };
  }, [value]);

  const handleSelectCity = (city: CityResult) => {
    isSelectedRef.current = true;
    onChangeText(city.displayName);
    setShowDropdown(false);
    setSuggestions([]);
    setSearchError(false);
  };

  return (
    <View style={[styles.container, style]}>
      {label && <Text style={styles.label}>{label}</Text>}
      <View style={styles.inputWrapper}>
        <TextInput
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor="#999"
          value={value}
          onChangeText={handleTextChange}
          onFocus={() => {
            if (suggestions.length > 0 && !isSelectedRef.current) {
              setShowDropdown(true);
            }
          }}
          onBlur={() => {
            setTimeout(() => {
              if (mountedRef.current) setShowDropdown(false);
            }, 180);
          }}
        />
        {loading ? (
          <ActivityIndicator size="small" color="#8B1E3F" style={styles.rightIcon} />
        ) : value ? (
          <TouchableOpacity
            style={styles.rightIcon}
            onPress={() => {
              isSelectedRef.current = false;
              onChangeText('');
              setSuggestions([]);
              setShowDropdown(false);
              setSearchError(false);
            }}
          >
            <Text style={{ fontSize: 14, color: '#999' }}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {searchError && (
        <Text style={styles.errorHint}>City suggestions unavailable — you can still type manually.</Text>
      )}

      {showDropdown && suggestions.length > 0 && (
        <ScrollView
          style={styles.dropdown}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
        >
          {suggestions.map((item, index) => (
            <TouchableOpacity
              key={`${item.displayName}-${index}`}
              style={[
                styles.dropdownItem,
                index === suggestions.length - 1 && { borderBottomWidth: 0 },
              ]}
              onPress={() => handleSelectCity(item)}
            >
              <Text style={styles.itemTitle}>📍 {item.name}</Text>
              <Text style={styles.itemSub}>
                {[item.state, item.country].filter(Boolean).join(', ')}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 14,
    zIndex: 999, // Ensure dropdown overlays subsequent form fields
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#2C1B1F',
    marginBottom: 6,
  },
  inputWrapper: {
    position: 'relative',
    justifyContent: 'center',
  },
  input: {
    backgroundColor: '#FFF',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: '#2C1B1F',
    paddingRight: 40,
  },
  rightIcon: {
    position: 'absolute',
    right: 14,
    alignSelf: 'center',
  },
  dropdown: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EFEAE2',
    borderRadius: 12,
    marginTop: 4,
    maxHeight: 200,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
  },
  errorHint: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 4,
  },
  dropdownItem: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
  itemSub: {
    fontSize: 12,
    color: '#6B7280',
    marginTop: 2,
    marginLeft: 20,
  },
});
