import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  SafeAreaView,
  Modal,
  Alert,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';

const STORAGE_KEY = '@abonelik_listesi_v1';
const FREE_LIMIT = 4;

export default function App() {
  const [subscriptions, setSubscriptions] = useState([]);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [billingDay, setBillingDay] = useState('');
  const [isPremium, setIsPremium] = useState(false);
  const [paywallVisible, setPaywallVisible] = useState(false);

  useEffect(() => {
    loadSubscriptions();
  }, []);

  useEffect(() => {
    saveSubscriptions(subscriptions);
  }, [subscriptions]);

  const loadSubscriptions = async () => {
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved) {
        setSubscriptions(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Veri yüklenemedi:', e);
    }
  };

  const saveSubscriptions = async (items) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (e) {
      console.error('Veri kaydedilemedi:', e);
    }
  };

  const handleAddPress = () => {
    if (!isPremium && subscriptions.length >= FREE_LIMIT) {
      setPaywallVisible(true);
      return;
    }

    const cleanName = name.trim();
    const numericPrice = parseFloat(price.replace(',', '.'));
    const numericDay = parseInt(billingDay, 10);

    if (!cleanName || isNaN(numericPrice) || numericPrice <= 0) {
      Alert.alert('Eksik Bilgi', 'Lütfen geçerli bir abonelik adı ve tutar girin.');
      return;
    }

    const validDay =
      !isNaN(numericDay) && numericDay >= 1 && numericDay <= 31 ? numericDay : 1;

    const newItem = {
      id: Date.now().toString(),
      name: cleanName,
      price: numericPrice,
      billingDay: validDay,
    };

    setSubscriptions((prev) => [newItem, ...prev]);
    setName('');
    setPrice('');
    setBillingDay('');
  };

  const handleDelete = (id) => {
    setSubscriptions((prev) => prev.filter((item) => item.id !== id));
  };

  const monthlyTotal = subscriptions.reduce((sum, item) => sum + item.price, 0);
  const yearlyTotal = monthlyTotal * 12;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      {/* Üst Özet Kartı */}
      <View style={styles.headerCard}>
        <View style={styles.topRow}>
          <Text style={styles.appTitle}>Abonelik Takip</Text>
          <TouchableOpacity
            style={[styles.badge, isPremium && styles.premiumBadge]}
            onPress={() => setPaywallVisible(true)}
          >
            <Text style={styles.badgeText}>
              {isPremium ? 'PREMIUM AKTİF' : `ÜCRETSİZ (${subscriptions.length}/${FREE_LIMIT})`}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.totalLabel}>Aylık Toplam Gider</Text>
        <Text style={styles.totalAmount}>{monthlyTotal.toFixed(2)} ₺</Text>
        <Text style={styles.subTotal}>Yıllık tahmini: {yearlyTotal.toFixed(2)} ₺</Text>
      </View>

      {/* Yeni Abonelik Ekleme Alanı */}
      <View style={styles.formBox}>
        <TextInput
          style={styles.input}
          placeholder="Abonelik adı (Örn: Netflix, Spotify)"
          placeholderTextColor="#94a3b8"
          value={name}
          onChangeText={setName}
        />
        <View style={styles.rowInputs}>
          <TextInput
            style={[styles.input, styles.halfInput]}
            placeholder="Aylık tutar (₺)"
            placeholderTextColor="#94a3b8"
            keyboardType="decimal-pad"
            value={price}
            onChangeText={setPrice}
          />
          <TextInput
            style={[styles.input, styles.halfInput]}
            placeholder="Ödeme günü (1-31)"
            placeholderTextColor="#94a3b8"
            keyboardType="number-pad"
            maxLength={2}
            value={billingDay}
            onChangeText={setBillingDay}
          />
        </View>
        <TouchableOpacity style={styles.addButton} onPress={handleAddPress}>
          <Text style={styles.addButtonText}>+ Abonelik Ekle</Text>
        </TouchableOpacity>
      </View>

      {/* Abonelik Listesi */}
      <FlatList
        data={subscriptions}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            Henüz abonelik eklenmedi. İlk aboneliğini yukarıdan ekle.
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.itemCard}>
            <View>
              <Text style={styles.itemName}>{item.name}</Text>
              <Text style={styles.itemDay}>Her ayın {item.billingDay}. günü</Text>
            </View>
            <View style={styles.itemRight}>
              <Text style={styles.itemPrice}>{item.price.toFixed(2)} ₺</Text>
              <TouchableOpacity onPress={() => handleDelete(item.id)}>
                <Text style={styles.deleteText}>Sil</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      />

      {/* Reklam Alanı (AdMob Entegrasyonu İçin Hazır Yer Tutucu) */}
      {!isPremium && (
        <View style={styles.adPlaceholder}>
          <Text style={styles.adText}>Reklam Alanı (AdMob Banner)</Text>
        </View>
      )}

      {/* Premium / Paywall Penceresi */}
      <Modal visible={paywallVisible} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Abonelik Takip Premium</Text>
            <Text style={styles.modalBenefit}>• Sınırsız abonelik ve sabit gider ekleme</Text>
            <Text style={styles.modalBenefit}>• Tüm banner ve geçiş reklamlarını kaldır</Text>
            <Text style={styles.modalBenefit}>• Yıllık harcama ve tasarruf özetleri</Text>

            <TouchableOpacity
              style={styles.premiumActionBtn}
              onPress={() => {
                setIsPremium(true);
                setPaywallVisible(false);
                Alert.alert('Bilgi', 'Test amaçlı Premium modu açıldı. Gerçek satışta RevenueCat bağlanacak.');
              }}
            >
              <Text style={styles.premiumActionText}>Premium'a Geç (Test)</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => setPaywallVisible(false)}
            >
              <Text style={styles.closeBtnText}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f1f5f9',
  },
  headerCard: {
    backgroundColor: '#0f172a',
    padding: 20,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  appTitle: {
    color: '#ffffff',
    fontSize: 20,
    fontWeight: '700',
  },
  badge: {
    backgroundColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
  },
  premiumBadge: {
    backgroundColor: '#059669',
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '700',
  },
  totalLabel: {
    color: '#94a3b8',
    fontSize: 13,
  },
  totalAmount: {
    color: '#ffffff',
    fontSize: 34,
    fontWeight: '800',
    marginTop: 2,
  },
  subTotal: {
    color: '#cbd5e1',
    fontSize: 13,
    marginTop: 4,
  },
  formBox: {
    backgroundColor: '#ffffff',
    margin: 16,
    padding: 14,
    borderRadius: 16,
    gap: 10,
  },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#0f172a',
  },
  rowInputs: {
    flexDirection: 'row',
    gap: 10,
  },
  halfInput: {
    flex: 1,
  },
  addButton: {
    backgroundColor: '#2563eb',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  addButtonText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 15,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 20,
    gap: 10,
  },
  emptyText: {
    textAlign: 'center',
    color: '#64748b',
    marginTop: 20,
    fontSize: 14,
  },
  itemCard: {
    backgroundColor: '#ffffff',
    padding: 14,
    borderRadius: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  itemDay: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  itemRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  itemPrice: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  deleteText: {
    fontSize: 12,
    color: '#dc2626',
    fontWeight: '600',
  },
  adPlaceholder: {
    backgroundColor: '#e2e8f0',
    paddingVertical: 12,
    alignItems: 'center',
    borderTopWidth: 1,
    borderColor: '#cbd5e1',
  },
  adText: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 22,
    gap: 12,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0f172a',
  },
  modalBenefit: {
    fontSize: 14,
    color: '#334155',
  },
  premiumActionBtn: {
    backgroundColor: '#059669',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  premiumActionText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 15,
  },
  closeBtn: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  closeBtnText: {
    color: '#64748b',
    fontWeight: '600',
  },
});
