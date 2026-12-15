import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  Modal,
  Alert,
  ScrollView,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';

const STORAGE_KEY = '@odeme_takip_v3';
const FREE_LIMIT = 5;

const CATEGORIES = ['Kredi', 'Kredi Kartı', 'Taksit', 'Abonelik', 'Fatura'];
const PAYMENT_TYPES = [
  { key: 'recurring', label: 'Aylık Düzenli' },
  { key: 'installment', label: 'Taksitli' },
  { key: 'one_time', label: 'Tek Sefer' },
];

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

function parseDateToYMD(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDisplayDate(ymdString) {
  if (!ymdString) return '';
  const parts = ymdString.split('-');
  if (parts.length !== 3) return ymdString;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function getDefaultDueDateYMD(dayOfMonth) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const maxDayInMonth = new Date(year, month + 1, 0).getDate();
  const clampedDay = Math.min(Math.max(dayOfMonth || now.getDate(), 1), maxDayInMonth);
  return parseDateToYMD(new Date(year, month, clampedDay));
}

function getDaysRemaining(dueDateYMD) {
  if (!dueDateYMD) return 0;
  const [y, m, d] = dueDateYMD.split('-').map(Number);
  const due = new Date(y, m - 1, d);
  due.setHours(0, 0, 0, 0);

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const diffMs = due.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export default function App() {
  const [payments, setPayments] = useState([]);
  const [isPremium, setIsPremium] = useState(false);

  // Yeni ödeme modalı
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDayInput, setDueDayInput] = useState('');
  const [category, setCategory] = useState('Kredi Kartı');
  const [paymentType, setPaymentType] = useState('recurring');
  const [installmentsLeft, setInstallmentsLeft] = useState('');

  // Kısmi ödeme modalı
  const [partialModalItem, setPartialModalItem] = useState(null);
  const [partialAmountInput, setPartialAmountInput] = useState('');

  // Erteleme modalı
  const [postponeModalItem, setPostponeModalItem] = useState(null);
  const [customDateInput, setCustomDateInput] = useState(''); // GG.AA.YYYY

  // Paywall modalı
  const [paywallVisible, setPaywallVisible] = useState(false);

  const lastDueReminderRef = useRef(0);

  useEffect(() => {
    loadPayments();
    setupNotifications();
  }, []);

  useEffect(() => {
    savePayments(payments);
    evaluateReminders(payments);
  }, [payments]);

  const setupNotifications = async () => {
    try {
      if (Platform.OS === 'web') return;
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== 'granted') return;

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('payment-reminders', {
          name: 'Ödeme Hatırlatıcıları',
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 250, 250, 250],
        });
      }
    } catch (e) {
      // Bildirim izni ortamda desteklenmiyorsa sessiz geç
    }
  };

  const triggerLocalNotification = async (notifTitle, body) => {
    try {
      if (Platform.OS === 'web') return;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: notifTitle,
          body,
          sound: true,
        },
        trigger: null,
      });
    } catch (e) {
      // Sessiz geç
    }
  };

  const evaluateReminders = (list) => {
    const unpaid = list.filter((p) => !p.isPaid && p.remainingAmount > 0);
    const dueTodayItems = unpaid.filter((p) => getDaysRemaining(p.dueDate) <= 0);
    const threeDayItems = unpaid.filter((p) => getDaysRemaining(p.dueDate) === 3);
    const sevenDayItems = unpaid.filter((p) => getDaysRemaining(p.dueDate) === 7);

    // Son gün ödemesi yapılmadıysa daha sık hatırlatma yap
    if (dueTodayItems.length > 0) {
      const now = Date.now();
      if (now - lastDueReminderRef.current > 25000) {
        lastDueReminderRef.current = now;
        const names = dueTodayItems.map((x) => `${x.title} (${x.remainingAmount.toFixed(0)} ₺)`).join(', ');
        triggerLocalNotification(
          'SON GÜN! Ödeme Tamamlanmadı',
          `Bugün son ödeme günü olan borçlar: ${names}. Ödendi işaretlenene kadar takip ediliyor.`
        );
      }
      return;
    }

    if (threeDayItems.length > 0) {
      const names = threeDayItems.map((x) => x.title).join(', ');
      triggerLocalNotification('Ödemeye 3 Gün Kaldı', `Yaklaşan ödemeler: ${names}`);
    } else if (sevenDayItems.length > 0) {
      const names = sevenDayItems.map((x) => x.title).join(', ');
      triggerLocalNotification('Ödemeye 7 Gün Kaldı', `Planlanan ödemeler: ${names}`);
    }
  };

  const loadPayments = async () => {
    try {
      const saved = await AsyncStorage.getItem(STORAGE_KEY);
      if (saved) {
        setPayments(JSON.parse(saved));
      }
    } catch (e) {
      console.error('Veri yüklenemedi:', e);
    }
  };

  const savePayments = async (items) => {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch (e) {
      console.error('Veri kaydedilemedi:', e);
    }
  };

  const openAddModal = () => {
    if (!isPremium && payments.length >= FREE_LIMIT) {
      setPaywallVisible(true);
      return;
    }
    setAddModalVisible(true);
  };

  const handleCreatePayment = () => {
    const cleanTitle = title.trim();
    const numericAmount = parseFloat(amount.replace(',', '.'));
    const numericDay = parseInt(dueDayInput, 10);
    const numericInstallments = parseInt(installmentsLeft, 10);

    if (!cleanTitle || isNaN(numericAmount) || numericAmount <= 0) {
      Alert.alert('Eksik Bilgi', 'Lütfen geçerli bir ödeme adı ve tutar girin.');
      return;
    }

    let validInstallments = null;
    if (paymentType === 'installment') {
      if (isNaN(numericInstallments) || numericInstallments < 1) {
        Alert.alert('Taksit Bilgisi', 'Lütfen kalan taksit sayısını girin.');
        return;
      }
      validInstallments = numericInstallments;
    }

    const dueDate = getDefaultDueDateYMD(
      !isNaN(numericDay) && numericDay >= 1 && numericDay <= 31 ? numericDay : new Date().getDate()
    );

    const newItem = {
      id: Date.now().toString(),
      title: cleanTitle,
      totalAmount: numericAmount,
      remainingAmount: numericAmount,
      paidAmount: 0,
      dueDate,
      category,
      paymentType,
      installmentsLeft: validInstallments,
      isPaid: false,
    };

    setPayments((prev) => [newItem, ...prev]);
    setTitle('');
    setAmount('');
    setDueDayInput('');
    setInstallmentsLeft('');
    setAddModalVisible(false);
  };

  const handleMarkFullyPaid = (item) => {
    setPayments((prev) =>
      prev.map((p) => {
        if (p.id !== item.id) return p;

        if (p.isPaid) {
          // Geri al
          const restoredRem = p.totalAmount;
          const restoredInst =
            p.paymentType === 'installment' && typeof p.installmentsLeft === 'number'
              ? p.installmentsLeft + 1
              : p.installmentsLeft;
          return {
            ...p,
            isPaid: false,
            remainingAmount: restoredRem,
            paidAmount: 0,
            installmentsLeft: restoredInst,
          };
        }

        // Tamamen ödendi
        let nextInst = p.installmentsLeft;
        if (p.paymentType === 'installment' && typeof p.installmentsLeft === 'number') {
          nextInst = Math.max(0, p.installmentsLeft - 1);
        }

        return {
          ...p,
          isPaid: true,
          remainingAmount: 0,
          paidAmount: p.totalAmount,
          installmentsLeft: nextInst,
        };
      })
    );
  };

  const handleConfirmPartialPayment = () => {
    if (!partialModalItem) return;
    const paidVal = parseFloat(partialAmountInput.replace(',', '.'));

    if (isNaN(paidVal) || paidVal <= 0) {
      Alert.alert('Geçersiz Tutar', 'Lütfen ödenen tutarı girin.');
      return;
    }

    if (paidVal >= partialModalItem.remainingAmount) {
      handleMarkFullyPaid(partialModalItem);
      setPartialModalItem(null);
      setPartialAmountInput('');
      return;
    }

    setPayments((prev) =>
      prev.map((p) => {
        if (p.id !== partialModalItem.id) return p;
        const nextRemaining = Math.max(0, p.remainingAmount - paidVal);
        return {
          ...p,
          remainingAmount: nextRemaining,
          paidAmount: (p.paidAmount || 0) + paidVal,
          isPaid: nextRemaining === 0,
        };
      })
    );

    setPartialModalItem(null);
    setPartialAmountInput('');
  };

  const handlePostponeNextMonth = (item) => {
    const [y, m, d] = item.dueDate.split('-').map(Number);
    const nextMonthDate = new Date(y, m, 1); // m is 1-based, so in JS Date(y, m, 1) is next month
    const maxDay = new Date(nextMonthDate.getFullYear(), nextMonthDate.getMonth() + 1, 0).getDate();
    const targetDay = Math.min(d || 1, maxDay);
    const finalDate = new Date(nextMonthDate.getFullYear(), nextMonthDate.getMonth(), targetDay);

    setPayments((prev) =>
      prev.map((p) =>
        p.id === item.id
          ? {
              ...p,
              dueDate: parseDateToYMD(finalDate),
              isPaid: false,
            }
          : p
      )
    );
    setPostponeModalItem(null);
    setCustomDateInput('');
  };

  const handlePostponeCustomDate = () => {
    if (!postponeModalItem) return;
    // Beklenen format: GG.AA.YYYY
    const match = customDateInput.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (!match) {
      Alert.alert('Tarih Formatı', 'Lütfen tarihi GG.AA.YYYY formatında girin (Örn: 25.01.2027).');
      return;
    }
    const day = parseInt(match[1], 10);
    const month = parseInt(match[2], 10);
    const year = parseInt(match[3], 10);
    const testDate = new Date(year, month - 1, day);

    if (
      testDate.getFullYear() !== year ||
      testDate.getMonth() !== month - 1 ||
      testDate.getDate() !== day
    ) {
      Alert.alert('Geçersiz Tarih', 'Lütfen geçerli bir takvim tarihi girin.');
      return;
    }

    setPayments((prev) =>
      prev.map((p) =>
        p.id === postponeModalItem.id
          ? {
              ...p,
              dueDate: parseDateToYMD(testDate),
              isPaid: false,
            }
          : p
      )
    );
    setPostponeModalItem(null);
    setCustomDateInput('');
  };

  const handleDelete = (id) => {
    setPayments((prev) => prev.filter((item) => item.id !== id));
  };

  const { pendingList, paidList, pendingTotal, paidTotal, urgentAlerts } = useMemo(() => {
    const pending = payments.filter((p) => !p.isPaid && p.remainingAmount > 0);
    const paid = payments.filter((p) => p.isPaid || p.remainingAmount === 0);

    const pTotal = pending.reduce((sum, item) => sum + item.remainingAmount, 0);
    const dTotal = paid.reduce((sum, item) => sum + (item.paidAmount || item.totalAmount), 0);

    const alerts = [];
    pending.forEach((item) => {
      const days = getDaysRemaining(item.dueDate);
      if (days <= 0) {
        alerts.push({
          id: item.id,
          level: 'today',
          text: `${item.title} — SON GÜN! (${item.remainingAmount.toFixed(0)} ₺)`,
        });
      } else if (days === 3) {
        alerts.push({
          id: item.id,
          level: 'soon',
          text: `${item.title} — 3 gün kaldı (${item.remainingAmount.toFixed(0)} ₺)`,
        });
      } else if (days === 7) {
        alerts.push({
          id: item.id,
          level: 'info',
          text: `${item.title} — 7 gün kaldı (${item.remainingAmount.toFixed(0)} ₺)`,
        });
      }
    });

    return {
      pendingList: pending,
      paidList: paid,
      pendingTotal: pTotal,
      paidTotal: dTotal,
      urgentAlerts: alerts,
    };
  }, [payments]);

  const renderDayBadge = (item) => {
    const days = getDaysRemaining(item.dueDate);
    if (days < 0) {
      return <Text style={[styles.statusPill, styles.pillDanger]}>Gecikti ({Math.abs(days)} gün)</Text>;
    }
    if (days === 0) {
      return <Text style={[styles.statusPill, styles.pillToday]}>BUGÜN SON GÜN</Text>;
    }
    if (days <= 3) {
      return <Text style={[styles.statusPill, styles.pillWarn]}>{days} gün kaldı</Text>;
    }
    if (days <= 7) {
      return <Text style={[styles.statusPill, styles.pillInfo]}>{days} gün kaldı</Text>;
    }
    return <Text style={[styles.statusPill, styles.pillNeutral]}>{days} gün kaldı</Text>;
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="light" />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Üst Özet & Hızlı Aksiyon */}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View>
              <Text style={styles.heroLabel}>BU AY ÖDEME BEKLEYEN</Text>
              <Text style={styles.heroAmount}>{pendingTotal.toFixed(2)} ₺</Text>
            </View>

            <TouchableOpacity
              style={[styles.planBadge, isPremium && styles.planBadgePro]}
              onPress={() => setPaywallVisible(true)}
            >
              <Text style={styles.planBadgeText}>
                {isPremium ? 'PREMIUM' : `${payments.length}/${FREE_LIMIT} ÜCRETSİZ`}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.heroFooter}>
            <Text style={styles.heroSub}>Bu Ay Ödenen: {paidTotal.toFixed(2)} ₺</Text>
            <TouchableOpacity style={styles.newPaymentBtn} onPress={openAddModal}>
              <Text style={styles.newPaymentBtnText}>+ Yeni Ödeme</Text>
            </TouchableOpacity>
          </View>

          {/* 7 Gün / 3 Gün / Son Gün Hatırlatma Şeridi */}
          {urgentAlerts.length > 0 && (
            <View style={styles.reminderBanner}>
              <Text style={styles.reminderHeading}>Yaklaşan & Son Gün Bildirimleri</Text>
              {urgentAlerts.map((a) => (
                <Text
                  key={a.id}
                  style={[
                    styles.reminderLine,
                    a.level === 'today' && styles.reminderToday,
                  ]}
                >
                  • {a.text}
                </Text>
              ))}
            </View>
          )}
        </View>

        {/* ÖDEME BEKLEYENLER BÖLÜMÜ */}
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeading}>Ödeme Bekleyenler</Text>
            <Text style={styles.countPill}>{pendingList.length}</Text>
          </View>

          {pendingList.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>Bekleyen ödeme bulunmuyor</Text>
              <Text style={styles.emptyDesc}>
                "+ Yeni Ödeme" butonuna basarak kredi, kart, taksit veya abonelik ekleyebilirsin.
              </Text>
            </View>
          ) : (
            pendingList.map((item) => {
              const hasPartial = item.remainingAmount < item.totalAmount;
              return (
                <View key={item.id} style={styles.paymentCard}>
                  <View style={styles.cardTopRow}>
                    <View style={styles.tagGroup}>
                      <Text style={styles.catChip}>{item.category}</Text>
                      {renderDayBadge(item)}
                      {item.paymentType === 'installment' && (
                        <Text style={styles.instChip}>{item.installmentsLeft ?? 0} taksit</Text>
                      )}
                    </View>
                    <TouchableOpacity onPress={() => handleDelete(item.id)}>
                      <Text style={styles.deleteLink}>Sil</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.cardMainRow}>
                    <View style={styles.titleCol}>
                      <Text style={styles.paymentTitle}>{item.title}</Text>
                      <Text style={styles.dueDateText}>
                        Son tarih: {formatDisplayDate(item.dueDate)}
                      </Text>
                      {hasPartial && (
                        <Text style={styles.partialNote}>
                          Toplam {item.totalAmount.toFixed(2)} ₺ • Ödenen: {item.paidAmount.toFixed(2)} ₺
                        </Text>
                      )}
                    </View>

                    <View style={styles.amountCol}>
                      <Text style={styles.remainingLabel}>Kalan</Text>
                      <Text style={styles.remainingAmount}>{item.remainingAmount.toFixed(2)} ₺</Text>
                    </View>
                  </View>

                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.btnPaid}
                      onPress={() => handleMarkFullyPaid(item)}
                    >
                      <Text style={styles.btnTextWhite}>Ödendi</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.btnPartial}
                      onPress={() => {
                        setPartialModalItem(item);
                        setPartialAmountInput('');
                      }}
                    >
                      <Text style={styles.btnTextDark}>Kısmi Öde</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.btnPostpone}
                      onPress={() => {
                        setPostponeModalItem(item);
                        setCustomDateInput('');
                      }}
                    >
                      <Text style={styles.btnTextDark}>Ertele</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}

          {/* Ödeme Bekleyenler Alt Toplam Kutusu */}
          <View style={styles.subtotalBarPending}>
            <Text style={styles.subtotalLabel}>Ödeme Bekleyenler Toplamı</Text>
            <Text style={styles.subtotalValuePending}>{pendingTotal.toFixed(2)} ₺</Text>
          </View>
        </View>

        {/* ÖDENENLER BÖLÜMÜ */}
        <View style={styles.sectionContainer}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionHeading}>Ödenenler</Text>
            <Text style={[styles.countPill, styles.countPillPaid]}>{paidList.length}</Text>
          </View>

          {paidList.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyDesc}>Henüz tamamlanmış ödeme yok.</Text>
            </View>
          ) : (
            paidList.map((item) => (
              <View key={item.id} style={styles.paidCard}>
                <View style={styles.paidInfoCol}>
                  <Text style={styles.paidTitle}>{item.title}</Text>
                  <Text style={styles.paidMeta}>
                    {item.category} • {formatDisplayDate(item.dueDate)}
                  </Text>
                </View>

                <View style={styles.paidRightCol}>
                  <Text style={styles.paidAmount}>
                    {(item.paidAmount || item.totalAmount).toFixed(2)} ₺
                  </Text>
                  <TouchableOpacity onPress={() => handleMarkFullyPaid(item)}>
                    <Text style={styles.undoText}>Geri Al</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}

          {/* Ödenenler Alt Toplam Kutusu */}
          <View style={styles.subtotalBarPaid}>
            <Text style={styles.subtotalLabel}>Ödenenler Toplamı</Text>
            <Text style={styles.subtotalValuePaid}>{paidTotal.toFixed(2)} ₺</Text>
          </View>
        </View>
      </ScrollView>

      {/* Reklam Yer Tutucu */}
      {!isPremium && (
        <View style={styles.adFooter}>
          <Text style={styles.adFooterText}>Reklam Alanı (AdMob Banner)</Text>
        </View>
      )}

      {/* YENİ ÖDEME EKLEME MODALI */}
      <Modal visible={addModalVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Yeni Ödeme Ekle</Text>

            <TextInput
              style={styles.input}
              placeholder="Ödeme adı (Örn: Konut Kredisi, Axess Kart)"
              placeholderTextColor="#94a3b8"
              value={title}
              onChangeText={setTitle}
            />

            <View style={styles.twoCol}>
              <TextInput
                style={[styles.input, styles.flex1]}
                placeholder="Tutar (₺)"
                placeholderTextColor="#94a3b8"
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={setAmount}
              />
              <TextInput
                style={[styles.input, styles.flex1]}
                placeholder="Ayın günü (1-31)"
                placeholderTextColor="#94a3b8"
                keyboardType="number-pad"
                maxLength={2}
                value={dueDayInput}
                onChangeText={setDueDayInput}
              />
            </View>

            <Text style={styles.fieldLabel}>Ödeme Türü</Text>
            <View style={styles.wrapRow}>
              {PAYMENT_TYPES.map((t) => {
                const active = paymentType === t.key;
                return (
                  <TouchableOpacity
                    key={t.key}
                    style={[styles.selectChip, active && styles.selectChipActive]}
                    onPress={() => setPaymentType(t.key)}
                  >
                    <Text style={[styles.selectChipText, active && styles.selectChipTextActive]}>
                      {t.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {paymentType === 'installment' && (
              <TextInput
                style={styles.input}
                placeholder="Kalan taksit sayısı (Örn: 6)"
                placeholderTextColor="#94a3b8"
                keyboardType="number-pad"
                value={installmentsLeft}
                onChangeText={setInstallmentsLeft}
              />
            )}

            <Text style={styles.fieldLabel}>Kategori</Text>
            <View style={styles.wrapRow}>
              {CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <TouchableOpacity
                    key={cat}
                    style={[styles.selectChip, active && styles.selectChipActive]}
                    onPress={() => setCategory(cat)}
                  >
                    <Text style={[styles.selectChipText, active && styles.selectChipTextActive]}>
                      {cat}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleCreatePayment}>
              <Text style={styles.btnTextWhite}>Kaydet</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setAddModalVisible(false)}>
              <Text style={styles.cancelBtnText}>Vazgeç</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* KISMİ ÖDEME MODALI */}
      <Modal visible={!!partialModalItem} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Kısmi Ödeme</Text>
            {partialModalItem && (
              <Text style={styles.modalSubtitle}>
                {partialModalItem.title} — Kalan borç: {partialModalItem.remainingAmount.toFixed(2)} ₺
              </Text>
            )}

            <TextInput
              style={styles.input}
              placeholder="Ödenen tutarı girin (₺)"
              placeholderTextColor="#94a3b8"
              keyboardType="decimal-pad"
              value={partialAmountInput}
              onChangeText={setPartialAmountInput}
            />

            <TouchableOpacity style={styles.primaryBtn} onPress={handleConfirmPartialPayment}>
              <Text style={styles.btnTextWhite}>Kısmi Ödemeyi İşle</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => {
                setPartialModalItem(null);
                setPartialAmountInput('');
              }}
            >
              <Text style={styles.cancelBtnText}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ERTELEME MODALI */}
      <Modal visible={!!postponeModalItem} animationType="fade" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Ödemeyi Ertele</Text>
            {postponeModalItem && (
              <Text style={styles.modalSubtitle}>
                {postponeModalItem.title} ({postponeModalItem.remainingAmount.toFixed(2)} ₺)
              </Text>
            )}

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => postponeModalItem && handlePostponeNextMonth(postponeModalItem)}
            >
              <Text style={styles.btnTextWhite}>Bir Sonraki Aya Ertele</Text>
            </TouchableOpacity>

            <Text style={styles.fieldLabel}>Veya Belirli Tarihe Ertele (GG.AA.YYYY)</Text>
            <TextInput
              style={styles.input}
              placeholder="Örn: 20.01.2027"
              placeholderTextColor="#94a3b8"
              value={customDateInput}
              onChangeText={setCustomDateInput}
            />

            <TouchableOpacity style={styles.secondaryDarkBtn} onPress={handlePostponeCustomDate}>
              <Text style={styles.btnTextWhite}>Bu Tarihe Ertele</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => {
                setPostponeModalItem(null);
                setCustomDateInput('');
              }}
            >
              <Text style={styles.cancelBtnText}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* PREMIUM MODALI */}
      <Modal visible={paywallVisible} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Ödeme Takip Premium</Text>
            <Text style={styles.modalBenefit}>• Sınırsız borç, taksit, kredi ve abonelik kaydı</Text>
            <Text style={styles.modalBenefit}>• Banner ve geçiş reklamlarını kaldır</Text>
            <Text style={styles.modalBenefit}>• Kısmi ödeme ve erteleme geçmişi</Text>

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => {
                setIsPremium(true);
                setPaywallVisible(false);
                Alert.alert('Bilgi', 'Test amaçlı Premium modu aktif edildi.');
              }}
            >
              <Text style={styles.btnTextWhite}>Premium'a Geç (Test)</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setPaywallVisible(false)}>
              <Text style={styles.cancelBtnText}>Kapat</Text>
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
    backgroundColor: '#f8fafc',
  },
  scrollContent: {
    paddingBottom: 28,
  },
  heroCard: {
    backgroundColor: '#0f172a',
    margin: 14,
    padding: 18,
    borderRadius: 22,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  heroLabel: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  heroAmount: {
    color: '#ffffff',
    fontSize: 32,
    fontWeight: '800',
    marginTop: 4,
  },
  planBadge: {
    backgroundColor: '#1e293b',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  planBadgePro: {
    backgroundColor: '#065f46',
    borderColor: '#10b981',
  },
  planBadgeText: {
    color: '#e2e8f0',
    fontSize: 11,
    fontWeight: '700',
  },
  heroFooter: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#1e293b',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroSub: {
    color: '#cbd5e1',
    fontSize: 13,
    fontWeight: '600',
  },
  newPaymentBtn: {
    backgroundColor: '#2563eb',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  newPaymentBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },
  reminderBanner: {
    marginTop: 14,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(248, 113, 113, 0.35)',
    borderRadius: 12,
    padding: 10,
  },
  reminderHeading: {
    color: '#fca5a5',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  reminderLine: {
    color: '#fde68a',
    fontSize: 12,
    marginTop: 2,
  },
  reminderToday: {
    color: '#fecaca',
    fontWeight: '800',
  },
  sectionContainer: {
    marginHorizontal: 14,
    marginTop: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0f172a',
  },
  countPill: {
    backgroundColor: '#dbeafe',
    color: '#1d4ed8',
    fontWeight: '800',
    fontSize: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
  },
  countPillPaid: {
    backgroundColor: '#dcfce7',
    color: '#15803d',
  },
  emptyCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  emptyDesc: {
    fontSize: 12,
    color: '#64748b',
    textAlign: 'center',
    marginTop: 4,
  },
  paymentCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  tagGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  catChip: {
    backgroundColor: '#eff6ff',
    color: '#1d4ed8',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  instChip: {
    backgroundColor: '#f3e8ff',
    color: '#6b21a8',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  statusPill: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  pillDanger: {
    backgroundColor: '#fee2e2',
    color: '#b91c1c',
  },
  pillToday: {
    backgroundColor: '#dc2626',
    color: '#ffffff',
  },
  pillWarn: {
    backgroundColor: '#fef3c7',
    color: '#b45309',
  },
  pillInfo: {
    backgroundColor: '#e0f2fe',
    color: '#0369a1',
  },
  pillNeutral: {
    backgroundColor: '#f1f5f9',
    color: '#475569',
  },
  deleteLink: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '600',
  },
  cardMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  titleCol: {
    flex: 1,
    paddingRight: 10,
  },
  paymentTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0f172a',
  },
  dueDateText: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  partialNote: {
    fontSize: 11,
    color: '#059669',
    fontWeight: '600',
    marginTop: 3,
  },
  amountCol: {
    alignItems: 'flex-end',
  },
  remainingLabel: {
    fontSize: 11,
    color: '#64748b',
  },
  remainingAmount: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0f172a',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  btnPaid: {
    flex: 1,
    backgroundColor: '#059669',
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  btnPartial: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  btnPostpone: {
    flex: 1,
    backgroundColor: '#f1f5f9',
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  btnTextWhite: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '700',
  },
  btnTextDark: {
    color: '#1e293b',
    fontSize: 12,
    fontWeight: '700',
  },
  subtotalBarPending: {
    backgroundColor: '#eef2ff',
    borderColor: '#c7d2fe',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
    marginBottom: 8,
  },
  subtotalBarPaid: {
    backgroundColor: '#ecfdf5',
    borderColor: '#a7f3d0',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
  },
  subtotalLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  subtotalValuePending: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1d4ed8',
  },
  subtotalValuePaid: {
    fontSize: 15,
    fontWeight: '800',
    color: '#047857',
  },
  paidCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    opacity: 0.85,
  },
  paidInfoCol: {
    flex: 1,
  },
  paidTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
    textDecorationLine: 'line-through',
  },
  paidMeta: {
    fontSize: 11,
    color: '#94a3b8',
    marginTop: 2,
  },
  paidRightCol: {
    alignItems: 'flex-end',
  },
  paidAmount: {
    fontSize: 15,
    fontWeight: '700',
    color: '#059669',
  },
  undoText: {
    fontSize: 11,
    color: '#2563eb',
    fontWeight: '600',
    marginTop: 2,
  },
  adFooter: {
    backgroundColor: '#e2e8f0',
    paddingVertical: 10,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#cbd5e1',
  },
  adFooterText: {
    color: '#475569',
    fontSize: 12,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'center',
    padding: 18,
  },
  modalSheet: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 20,
    gap: 10,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0f172a',
  },
  modalSubtitle: {
    fontSize: 13,
    color: '#475569',
  },
  modalBenefit: {
    fontSize: 13,
    color: '#334155',
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginTop: 2,
  },
  input: {
    backgroundColor: '#f8fafc',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0f172a',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
  },
  flex1: {
    flex: 1,
  },
  wrapRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  selectChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  selectChipActive: {
    backgroundColor: '#0f172a',
    borderColor: '#0f172a',
  },
  selectChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  selectChipTextActive: {
    color: '#ffffff',
  },
  primaryBtn: {
    backgroundColor: '#2563eb',
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
    marginTop: 4,
  },
  secondaryDarkBtn: {
    backgroundColor: '#0f172a',
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
  },
  cancelBtn: {
    paddingVertical: 8,
    alignItems: 'center',
  },
  cancelBtnText: {
    color: '#64748b',
    fontWeight: '600',
    fontSize: 13,
  },
});
