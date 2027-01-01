import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import {
  ACTIVE_VENDOR_CATEGORIES,
  VENDOR_BUDGET_OPTIONS,
  formatInrPrice,
  getVendorCategoryMeta,
  resolveVendorImageUrl,
  type VendorRecord,
} from '../../lib/vendor-constants';
import { listPublicVendors } from '../../lib/vendor-service';

interface VendorsScreenProps {
  onBack?: () => void;
  onSelectVendor?: (slug: string) => void;
}

export default function VendorsScreen({ onBack, onSelectVendor }: VendorsScreenProps) {
  const insets = useSafeAreaInsets();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchText, setSearchText] = useState<string>('');
  const [cityQuery, setCityQuery] = useState<string>('');
  const [maxPrice, setMaxPrice] = useState<string>('all');

  const [vendors, setVendors] = useState<VendorRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const requestIdRef = React.useRef(0);

  const loadVendors = useCallback(
    async (isRefresh = false) => {
      const reqId = ++requestIdRef.current;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);

      const { vendors: rows, error } = await listPublicVendors({
        category: selectedCategory,
        city: cityQuery.trim() || undefined,
        q: searchText.trim() || undefined,
        maxPrice: maxPrice !== 'all' ? Number(maxPrice) : undefined,
      });

      if (reqId !== requestIdRef.current) return;

      if (error) {
        setErrorMsg(error);
        setVendors([]);
      } else {
        setVendors(rows);
      }
      setLoading(false);
      setRefreshing(false);
    },
    [selectedCategory, cityQuery, searchText, maxPrice],
  );

  const isFirstLoadRef = React.useRef(true);
  useEffect(() => {
    if (isFirstLoadRef.current) {
      isFirstLoadRef.current = false;
      loadVendors(false);
      return;
    }
    const timer = setTimeout(() => {
      loadVendors(false);
    }, 220);
    return () => clearTimeout(timer);
  }, [loadVendors]);

  const hasActiveFilters =
    selectedCategory !== 'all' ||
    searchText.trim().length > 0 ||
    cityQuery.trim().length > 0 ||
    maxPrice !== 'all';

  const clearFilters = () => {
    setSelectedCategory('all');
    setSearchText('');
    setCityQuery('');
    setMaxPrice('all');
  };

  const renderVendorCard = ({ item }: { item: VendorRecord }) => {
    const catMeta = getVendorCategoryMeta(item.category);
    const coverUri = resolveVendorImageUrl(item.cover_image_url, item.cover_image_path);
    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.88}
        onPress={() => onSelectVendor?.(item.slug)}
      >
        <View style={styles.cardImageWrap}>
          {coverUri ? (
            <Image
              source={{ uri: coverUri }}
              style={styles.cardImage}
              contentFit="cover"
              transition={200}
            />
          ) : (
            <View style={styles.cardPlaceholder}>
              <Text style={styles.cardPlaceholderIcon}>{catMeta.icon}</Text>
              <Text style={styles.cardPlaceholderLabel}>{catMeta.singularLabel}</Text>
            </View>
          )}

          <View style={styles.badgeOverlayRow}>
            <View style={styles.categoryBadge}>
              <Text style={styles.categoryBadgeText}>
                {catMeta.icon} {catMeta.singularLabel}
              </Text>
            </View>
            {item.is_featured && (
              <View style={styles.featuredBadge}>
                <Text style={styles.featuredBadgeText}>★ Featured</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.business_name}
            </Text>
            {item.is_verified && (
              <View style={styles.verifiedBadge}>
                <Text style={styles.verifiedBadgeText}>✓ Verified</Text>
              </View>
            )}
          </View>

          <View style={styles.metaRow}>
            <Text style={styles.metaText} numberOfLines={1}>
              📍 {item.city}
            </Text>
            {item.experience_years != null && item.experience_years > 0 && (
              <Text style={styles.metaText}>• {item.experience_years}+ yrs exp</Text>
            )}
            {item.travels_outstation && (
              <Text style={styles.metaText}>• Outstation OK</Text>
            )}
          </View>

          {item.about ? (
            <Text style={styles.aboutPreview} numberOfLines={2}>
              {item.about}
            </Text>
          ) : null}

          {item.specialties.length > 0 && (
            <View style={styles.specRow}>
              {item.specialties.slice(0, 3).map((spec) => (
                <View key={spec} style={styles.specChip}>
                  <Text style={styles.specChipText}>{spec}</Text>
                </View>
              ))}
              {item.specialties.length > 3 && (
                <View style={styles.specChipMuted}>
                  <Text style={styles.specChipMutedText}>
                    +{item.specialties.length - 3} more
                  </Text>
                </View>
              )}
            </View>
          )}

          <View style={styles.cardFooter}>
            <View>
              <Text style={styles.priceLabel}>Starting from</Text>
              <Text style={styles.priceValue}>{formatInrPrice(item.starting_price)}</Text>
            </View>
            <Text style={styles.viewPortfolioLink}>View Portfolio →</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderHeader = () => (
    <View style={styles.filterSection}>
      <View style={styles.heroCard}>
        <Text style={styles.heroEyebrow}>✨ MANAPELLI WEDDING MARKETPLACE</Text>
        <Text style={styles.heroTitle}>Photographers & Makeup Artists</Text>
        <Text style={styles.heroSubtitle}>
          Explore portfolios, compare transparent packages, and connect directly with trusted wedding professionals.
        </Text>
      </View>

      {/* Category Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pillsRow}
      >
        <TouchableOpacity
          style={[styles.pill, selectedCategory === 'all' && styles.pillActive]}
          onPress={() => setSelectedCategory('all')}
          activeOpacity={0.8}
        >
          <Text style={[styles.pillText, selectedCategory === 'all' && styles.pillTextActive]}>
            All Services
          </Text>
        </TouchableOpacity>
        {ACTIVE_VENDOR_CATEGORIES.map((cat) => {
          const active = selectedCategory === cat.key;
          return (
            <TouchableOpacity
              key={cat.key}
              style={[styles.pill, active && styles.pillActive]}
              onPress={() => setSelectedCategory(cat.key)}
              activeOpacity={0.8}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {cat.icon} {cat.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Search & City Filters */}
      <View style={styles.searchCard}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search studio, candid, bridal HD..."
          placeholderTextColor="#998E90"
          value={searchText}
          onChangeText={setSearchText}
          returnKeyType="search"
          autoCorrect={false}
        />
        <TextInput
          style={styles.searchInput}
          placeholder="Filter by city (e.g. Hyderabad, Karimnagar)"
          placeholderTextColor="#998E90"
          value={cityQuery}
          onChangeText={setCityQuery}
          returnKeyType="search"
          autoCorrect={false}
        />

        {/* Budget Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.budgetRow}
        >
          {VENDOR_BUDGET_OPTIONS.map((opt) => {
            const active = maxPrice === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                style={[styles.budgetChip, active && styles.budgetChipActive]}
                onPress={() => setMaxPrice(opt.value)}
                activeOpacity={0.8}
              >
                <Text
                  style={[
                    styles.budgetChipText,
                    active && styles.budgetChipTextActive,
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {hasActiveFilters && (
          <TouchableOpacity style={styles.clearInlineBtn} onPress={clearFilters}>
            <Text style={styles.clearInlineText}>✕ Clear all filters</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        {onBack ? (
          <TouchableOpacity
            onPress={onBack}
            style={styles.backBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={styles.backBtnText}>‹ Back</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.headerSpacer} />
        )}
        <Text style={styles.headerTitle}>Wedding Services</Text>
        <View style={styles.headerSpacer} />
      </View>

      <FlatList
        data={loading ? [] : vendors}
        keyExtractor={(item) => item.id}
        renderItem={renderVendorCard}
        ListHeaderComponent={renderHeader()}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: Math.max(insets.bottom + 24, 36) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadVendors(true)}
            tintColor="#8B1E3F"
            colors={['#8B1E3F']}
          />
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.stateBox}>
              <ActivityIndicator size="large" color="#8B1E3F" />
              <Text style={styles.stateSubtitle}>Loading wedding services...</Text>
            </View>
          ) : errorMsg ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyIcon}>⚠️</Text>
              <Text style={styles.emptyTitle}>Could not load vendors</Text>
              <Text style={styles.emptySubtitle}>{errorMsg}</Text>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => loadVendors(false)}>
                <Text style={styles.primaryBtnText}>Try Again</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyIcon}>📸</Text>
              <Text style={styles.emptyTitle}>No matching vendors yet</Text>
              <Text style={styles.emptySubtitle}>
                {hasActiveFilters
                  ? 'Try clearing your city, search, or budget filters to view all available wedding professionals.'
                  : 'Verified Wedding Photographers and Bridal Makeup Artists are being onboarded now. Pull down to refresh anytime!'}
              </Text>
              {hasActiveFilters && (
                <TouchableOpacity style={styles.primaryBtn} onPress={clearFilters}>
                  <Text style={styles.primaryBtnText}>Clear Filters</Text>
                </TouchableOpacity>
              )}
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF7F2',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFEAE2',
  },
  backBtn: {
    paddingVertical: 4,
    paddingRight: 8,
    minWidth: 64,
  },
  backBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#8B1E3F',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#2D1A1E',
  },
  headerSpacer: {
    minWidth: 64,
  },
  listContent: {
    padding: 16,
    gap: 14,
  },
  filterSection: {
    gap: 12,
    marginBottom: 4,
  },
  heroCard: {
    backgroundColor: '#FFF0F3',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#F3D5DC',
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    color: '#8B1E3F',
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#2D1A1E',
    marginBottom: 4,
  },
  heroSubtitle: {
    fontSize: 13,
    color: '#5E4F52',
    lineHeight: 19,
  },
  pillsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5DDD3',
  },
  pillActive: {
    backgroundColor: '#8B1E3F',
    borderColor: '#8B1E3F',
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#5E4F52',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  searchCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    gap: 10,
  },
  searchInput: {
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#2D1A1E',
  },
  budgetRow: {
    gap: 8,
  },
  budgetChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD3',
  },
  budgetChipActive: {
    backgroundColor: '#2D1A1E',
    borderColor: '#2D1A1E',
  },
  budgetChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#5E4F52',
  },
  budgetChipTextActive: {
    color: '#FFFFFF',
  },
  clearInlineBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  clearInlineText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#8B1E3F',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EFEAE2',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  cardImageWrap: {
    width: '100%',
    height: 190,
    backgroundColor: '#F3ECE4',
    position: 'relative',
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  cardPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF5F6',
    gap: 6,
  },
  cardPlaceholderIcon: {
    fontSize: 36,
  },
  cardPlaceholderLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#8B1E3F',
  },
  badgeOverlayRow: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    gap: 6,
  },
  categoryBadge: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  categoryBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#2D1A1E',
  },
  featuredBadge: {
    backgroundColor: '#D97706',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  featuredBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cardBody: {
    padding: 14,
    gap: 6,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: '#2D1A1E',
  },
  verifiedBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  verifiedBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#047857',
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  metaText: {
    fontSize: 12,
    color: '#6F6164',
    fontWeight: '500',
  },
  aboutPreview: {
    fontSize: 13,
    color: '#5E4F52',
    lineHeight: 19,
    marginTop: 2,
  },
  specRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  specChip: {
    backgroundColor: '#FFF0F3',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  specChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#8B1E3F',
  },
  specChipMuted: {
    backgroundColor: '#F3ECE4',
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  specChipMutedText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#6F6164',
  },
  cardFooter: {
    marginTop: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F3ECE4',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  priceLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#8E8083',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  priceValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#2D1A1E',
  },
  viewPortfolioLink: {
    fontSize: 13,
    fontWeight: '700',
    color: '#8B1E3F',
  },
  stateBox: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 10,
  },
  stateSubtitle: {
    fontSize: 14,
    color: '#6F6164',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#DCCFC2',
    padding: 28,
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  emptyIcon: {
    fontSize: 36,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#2D1A1E',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#6F6164',
    textAlign: 'center',
    lineHeight: 20,
  },
  primaryBtn: {
    marginTop: 6,
    backgroundColor: '#8B1E3F',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 10,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
});
