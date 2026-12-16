import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  SafeAreaView,
  StatusBar as RNStatusBar,
  Modal,
  Alert,
  ScrollView,
  Platform,
  Share,
  Appearance,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';

const STORAGE_KEY = '@odeme_takip_v12_calendar_split';
const FREE_LIMIT = 5;

const MONTHS_TR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const DAYS_TR = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

const DEFAULT_CATEGORIES = [
  { name: 'Kredi Kartı', color: '#ef4444' },
  { name: 'Borç', color: '#f59e0b' },
  { name: 'Kredi', color: '#2563eb' },
  { name: 'Ev & Kira', color: '#10b981' },
  { name: 'Faturalar', color: '#f97316' },
  { name: 'Abonelikler', color: '#ec4899' },
];

const QUICK_TEMPLATES = [
  { label: 'Kredi Kartı', title: 'Kredi Kartı Ekstresi', category: 'Kredi Kartı', type: 'recurring' },
  { label: 'Kira', title: 'Ev Kirası', category: 'Ev & Kira', type: 'recurring' },
  { label: 'Fatura', title: 'Elektrik / Su / İnternet', category: 'Faturalar', type: 'recurring' },
  { label: 'Taksit', title: 'Taksitli Alışveriş', category: 'Borç', type: 'installment' },
];

const COLOR_PALETTE = [
  '#2563eb',
  '#10b981',
  '#ef4444',
  '#f59e0b',
  '#8b5cf6',
  '#ec4899',
  '#06b6d4',
  '#f97316',
];

const PAYMENT_TYPES = [
  { key: 'recurring', label: 'Aylık Düzenli' },
  { key: 'installment', label: 'Taksitli' },
  { key: 'one_time', label: 'Tek Sefer' },
];

const LIGHT_THEME = {
  isDark: false,
  bg: '#f1f5f9',
  surface: '#ffffff',
  surfaceAlt: '#f8fafc',
  surfaceSoftBlue: '#e8effc',
  border: '#e2e8f0',
  borderBlue: '#bfdbfe',
  borderGreen: '#bbf7d0',
  textPrimary: '#0f172a',
  textSecondary: '#475569',
  textMuted: '#64748b',
  accent: '#2563eb',
  accentSoft: '#eff6ff',
  pillInactive: '#f1f5f9',
  activeMonthBg: '#0f172a',
  modalBackdrop: 'rgba(15, 23, 42, 0.55)',
  alertBg: '#fffbeb',
  alertBorder: '#fde68a',
  alertTitle: '#b45309',
  alertLine: '#78350f',
};

const DARK_THEME = {
  isDark: true,
  bg: '#090d16',
  surface: '#111827',
  surfaceAlt: '#1a2334',
  surfaceSoftBlue: '#132238',
  border: '#1f2937',
  borderBlue: '#1d4ed8',
  borderGreen: '#166534',
  textPrimary: '#f8fafc',
  textSecondary: '#cbd5e1',
  textMuted: '#94a3b8',
  accent: '#3b82f6',
  accentSoft: '#172554',
  pillInactive: '#1e293b',
  activeMonthBg: '#2563eb',
  modalBackdrop: 'rgba(2, 6, 23, 0.78)',
  alertBg: '#271c07',
  alertBorder: '#78350f',
  alertTitle: '#fbbf24',
  alertLine: '#fde68a',
};

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

function toYMD(year, monthIndex, day) {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function nowStampTR() {
  const d = new Date();
  const datePart = toYMD(d.getFullYear(), d.getMonth(), d.getDate()).split('-').reverse().join('.');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${datePart} ${hh}:${mm}`;
}

function buildClampedYMD(year, monthIndex, desiredDay) {
  const normalizedDate = new Date(year, monthIndex, 1);
  const targetYear = normalizedDate.getFullYear();
  const targetMonth = normalizedDate.getMonth();
  const maxDays = new Date(targetYear, targetMonth + 1, 0).getDate();
  const safeDay = Math.min(Math.max(desiredDay || 1, 1), maxDays);
  return toYMD(targetYear, targetMonth, safeDay);
}

function formatDisplayDate(ymd) {
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-');
  return `${d}.${m}.${y}`;
}

function getDaysDiffFromToday(ymd) {
  if (!ymd) return 0;
  const [y, m, d] = ymd.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  target.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function parsePositiveNum(raw) {
  const n = parseFloat(String(raw || '0').replace(',', '.'));
  return isNaN(n) || n < 0 ? 0 : n;
}

export default function App() {
  const now = new Date();
  const [activeTab, setActiveTab] = useState('gider');
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState(now.getDate());

  const [expandedCardId, setExpandedCardId] = useState(null);
  const [hideAmounts, setHideAmounts] = useState(false);

  const [themeMode, setThemeMode] = useState('system');
  const [systemScheme, setSystemScheme] = useState(Appearance.getColorScheme() || 'light');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [payments, setPayments] = useState([]);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);

  const [salaryIncome, setSalaryIncome] = useState(0);
  const [extraIncome, setExtraIncome] = useState(0);
  const [customIncomeLabel, setCustomIncomeLabel] = useState('');
  const [customIncomeAmount, setCustomIncomeAmount] = useState(0);

  const [expenseLimit, setExpenseLimit] = useState(0);
  const [incomeModalVisible, setIncomeModalVisible] = useState(false);
  const [salaryInput, setSalaryInput] = useState('');
  const [extraInput, setExtraInput] = useState('');
  const [customLabelInput, setCustomLabelInput] = useState('');
  const [customAmountInput, setCustomAmountInput] = useState('');
  const [limitInput, setLimitInput] = useState('');

  const [isPremium, setIsPremium] = useState(false);
  const [paywallVisible, setPaywallVisible] = useState(false);

  const [settingsModalVisible, setSettingsModalVisible] = useState(false);
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [detailModalItem, setDetailModalItem] = useState(null);

  const [addModalVisible, setAddModalVisible] = useState(false);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDayInput, setDueDayInput] = useState('');
  const [note, setNote] = useState('');
  const [category, setCategory] = useState('Kredi Kartı');
  const [paymentType, setPaymentType] = useState('recurring');
  const [installmentsLeft, setInstallmentsLeft] = useState('');

  const [categoryModalVisible, setCategoryModalVisible] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryColor, setNewCategoryColor] = useState(COLOR_PALETTE[4]);
  const [categoryTargetContext, setCategoryTargetContext] = useState('add');

  const [editModalItem, setEditModalItem] = useState(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editDayInput, setEditDayInput] = useState('');
  const [editNote, setEditNote] = useState('');
  const [editCategory, setEditCategory] = useState('Kredi Kartı');

  const [cascadeConfirmData, setCascadeConfirmData] = useState(null);

  const [partialModalItem, setPartialModalItem] = useState(null);
  const [partialAmountInput, setPartialAmountInput] = useState('');

  const [postponeModalItem, setPostponeModalItem] = useState(null);
  const [customDateInput, setCustomDateInput] = useState('');

  const lastDueReminderRef = useRef(0);

  const resolvedDark =
    themeMode === 'dark' ? true : themeMode === 'light' ? false : systemScheme === 'dark';
  const theme = resolvedDark ? DARK_THEME : LIGHT_THEME;
  const styles = useMemo(() => createStyles(theme), [theme]);

  useEffect(() => {
    const sub = Appearance.addChangeListener(({ colorScheme }) => {
      setSystemScheme(colorScheme || 'light');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    loadData();
    setupNotifications();
  }, []);

  useEffect(() => {
    saveData();
    evaluateReminders(payments);
  }, [
    payments,
    salaryIncome,
    extraIncome,
    customIncomeLabel,
    customIncomeAmount,
    expenseLimit,
    categories,
    themeMode,
  ]);

  const getCategoryColor = (catName) => {
    const found = categories.find((c) => c.name === catName);
    return found ? found.color : '#2563eb';
  };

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
    } catch (e) {}
  };

  const triggerLocalNotification = async (notifTitle, body) => {
    try {
      if (Platform.OS === 'web') return;
      await Notifications.scheduleNotificationAsync({
        content: { title: notifTitle, body, sound: true },
        trigger: null,
      });
    } catch (e) {}
  };

  const evaluateReminders = (list) => {
    const unpaid = list.filter((p) => !p.isPaid && p.remainingAmount > 0);
    const dueToday = unpaid.filter((p) => getDaysDiffFromToday(p.dueDate) <= 0);
    const inThreeDays = unpaid.filter((p) => getDaysDiffFromToday(p.dueDate) === 3);
    const inSevenDays = unpaid.filter((p) => getDaysDiffFromToday(p.dueDate) === 7);

    if (dueToday.length > 0) {
      const nowMs = Date.now();
      if (nowMs - lastDueReminderRef.current > 25000) {
        lastDueReminderRef.current = nowMs;
        const names = dueToday.map((x) => `${x.title} (${x.remainingAmount.toFixed(0)} ₺)`).join(', ');
        triggerLocalNotification(
          'SON GÜN! Ödeme Bekliyor',
          `Bugün vadesi gelen ödemeler: ${names}. Ödendi işaretlenene kadar hatırlatılır.`
        );
      }
      return;
    }

    if (inThreeDays.length > 0) {
      triggerLocalNotification(
        'Ödemeye 3 Gün Kaldı',
        `Yaklaşan ödemeler: ${inThreeDays.map((x) => x.title).join(', ')}`
      );
    } else if (inSevenDays.length > 0) {
      triggerLocalNotification(
        'Ödemeye 7 Gün Kaldı',
        `Planlanan ödemeler: ${inSevenDays.map((x) => x.title).join(', ')}`
      );
    }
  };

  const loadData = async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed.payments)) setPayments(parsed.payments);
        if (typeof parsed.salaryIncome === 'number') setSalaryIncome(parsed.salaryIncome);
        if (typeof parsed.extraIncome === 'number') setExtraIncome(parsed.extraIncome);
        if (typeof parsed.customIncomeLabel === 'string') {
          setCustomIncomeLabel(parsed.customIncomeLabel);
        }
        if (typeof parsed.customIncomeAmount === 'number') {
          setCustomIncomeAmount(parsed.customIncomeAmount);
        }
        if (typeof parsed.expenseLimit === 'number') setExpenseLimit(parsed.expenseLimit);
        if (Array.isArray(parsed.categories) && parsed.categories.length > 0) {
          setCategories(parsed.categories);
        }
        if (parsed.themeMode === 'light' || parsed.themeMode === 'dark' || parsed.themeMode === 'system') {
          setThemeMode(parsed.themeMode);
        }
      }
    } catch (e) {}
  };

  const saveData = async () => {
    try {
      await AsyncStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          payments,
          salaryIncome,
          extraIncome,
          customIncomeLabel,
          customIncomeAmount,
          expenseLimit,
          categories,
          themeMode,
        })
      );
    } catch (e) {}
  };

  const handleExportBackup = async () => {
    try {
      const payload = JSON.stringify(
        {
          payments,
          salaryIncome,
          extraIncome,
          customIncomeLabel,
          customIncomeAmount,
          expenseLimit,
          categories,
          themeMode,
        },
        null,
        2
      );
      await Share.share({
        message: payload,
        title: 'Odeme Takip Yedek',
      });
    } catch (e) {
      Alert.alert('Yedekleme', 'Yedek verisi oluşturulamadı.');
    }
  };

  const handleImportBackup = () => {
    try {
      const parsed = JSON.parse(importJsonText.trim());
      if (!parsed || !Array.isArray(parsed.payments)) {
        Alert.alert('Hatalı Yedek', 'Geçerli bir yedek JSON formatı girin.');
        return;
      }
      setPayments(parsed.payments);
      if (typeof parsed.salaryIncome === 'number') setSalaryIncome(parsed.salaryIncome);
      if (typeof parsed.extraIncome === 'number') setExtraIncome(parsed.extraIncome);
      if (typeof parsed.customIncomeLabel === 'string') {
        setCustomIncomeLabel(parsed.customIncomeLabel);
      }
      if (typeof parsed.customIncomeAmount === 'number') {
        setCustomIncomeAmount(parsed.customIncomeAmount);
      }
      if (typeof parsed.expenseLimit === 'number') setExpenseLimit(parsed.expenseLimit);
      if (Array.isArray(parsed.categories) && parsed.categories.length > 0) {
        setCategories(parsed.categories);
      }
      setImportJsonText('');
      setImportModalVisible(false);
      setSettingsModalVisible(false);
      Alert.alert('Başarılı', 'Verilerin geri yüklendi.');
    } catch (e) {
      Alert.alert('Hatalı JSON', 'Yedek metni okunamadı. Lütfen eksiksiz yapıştırın.');
    }
  };

  const handleResetAllData = () => {
    Alert.alert(
      'Tüm Verileri Sıfırla',
      'Tüm ödemeler, gelir, gider limiti ve özel kategoriler silinecek. Emin misin?',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Sıfırla',
          style: 'destructive',
          onPress: () => {
            setPayments([]);
            setSalaryIncome(0);
            setExtraIncome(0);
            setCustomIncomeLabel('');
            setCustomIncomeAmount(0);
            setExpenseLimit(0);
            setCategories(DEFAULT_CATEGORIES);
            setSettingsModalVisible(false);
          },
        },
      ]
    );
  };

  const fmtMoney = (val) => {
    if (hideAmounts) return '*** ₺';
    const num = Number(val || 0);
    return `${num.toLocaleString('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ₺`;
  };

  const fmtCount = (val) => {
    if (hideAmounts) return '***';
    return String(val);
  };

  const formatRemainingDaysLabel = (ymd) => {
    if (hideAmounts) return '***';
    const diff = getDaysDiffFromToday(ymd);
    if (diff < 0) return `${Math.abs(diff)} gün gecikti`;
    if (diff === 0) return 'Bugün';
    return `${diff} gün kaldı`;
  };

  const shiftMonth = (delta) => {
    const next = new Date(selectedYear, selectedMonth + delta, 1);
    setSelectedYear(next.getFullYear());
    setSelectedMonth(next.getMonth());
    setSelectedDay(1);
    setExpandedCardId(null);
  };

  const uniqueSeriesCount = useMemo(() => {
    const keys = new Set(payments.map((p) => p.seriesId || p.id));
    return keys.size;
  }, [payments]);

  const openAddModal = () => {
    if (!isPremium && uniqueSeriesCount >= FREE_LIMIT) {
      setPaywallVisible(true);
      return;
    }
    setAddModalVisible(true);
  };

  const applyQuickTemplate = (tpl) => {
    setTitle(tpl.title);
    setCategory(tpl.category);
    setPaymentType(tpl.type);
    if (tpl.type === 'installment' && !installmentsLeft) {
      setInstallmentsLeft('6');
    }
  };

  const openNewCategoryModal = (context) => {
    setCategoryTargetContext(context);
    setNewCategoryName('');
    setNewCategoryColor(COLOR_PALETTE[categories.length % COLOR_PALETTE.length]);
    setCategoryModalVisible(true);
  };

  const handleCreateCustomCategory = () => {
    const cleanName = newCategoryName.trim();
    if (!cleanName) {
      Alert.alert('Kategori Adı', 'Lütfen bir kategori adı girin.');
      return;
    }

    const exists = categories.some(
      (c) => c.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (exists) {
      Alert.alert('Mevcut Kategori', 'Bu isimde bir kategori zaten var.');
      return;
    }

    const added = { name: cleanName, color: newCategoryColor };
    setCategories((prev) => [...prev, added]);

    if (categoryTargetContext === 'edit') {
      setEditCategory(cleanName);
    } else {
      setCategory(cleanName);
    }

    setNewCategoryName('');
    setCategoryModalVisible(false);
  };

  const handleCreatePayment = () => {
    const cleanTitle = title.trim();
    const numericAmount = parseFloat(amount.replace(',', '.'));
    const numericDay = parseInt(dueDayInput, 10);
    const numericInst = parseInt(installmentsLeft, 10);

    if (!cleanTitle || isNaN(numericAmount) || numericAmount <= 0) {
      Alert.alert('Eksik Bilgi', 'Lütfen ödeme adını ve geçerli bir tutar girin.');
      return;
    }

    let repeatMonths = 1;
    if (paymentType === 'installment') {
      if (isNaN(numericInst) || numericInst < 1) {
        Alert.alert('Taksit Bilgisi', 'Lütfen taksit sayısını girin.');
        return;
      }
      repeatMonths = Math.min(numericInst, 60);
    } else if (paymentType === 'recurring') {
      repeatMonths = 12;
    }

    const desiredDay = !isNaN(numericDay) && numericDay >= 1 && numericDay <= 31 ? numericDay : selectedDay;
    const seriesId = `series-${Date.now()}`;
    const generatedItems = [];

    for (let i = 0; i < repeatMonths; i++) {
      const dueDate = buildClampedYMD(selectedYear, selectedMonth + i, desiredDay);
      generatedItems.push({
        id: `${seriesId}-${i}`,
        seriesId,
        title: cleanTitle,
        note: note.trim(),
        totalAmount: numericAmount,
        remainingAmount: numericAmount,
        paidAmount: 0,
        dueDate,
        category,
        paymentType,
        installmentIndex: paymentType === 'installment' ? i + 1 : null,
        installmentTotal: paymentType === 'installment' ? repeatMonths : null,
        isPaid: false,
        history: [`${nowStampTR()} • Oluşturuldu`],
      });
    }

    setPayments((prev) => [...generatedItems, ...prev]);
    setTitle('');
    setAmount('');
    setDueDayInput('');
    setNote('');
    setInstallmentsLeft('');
    setAddModalVisible(false);
  };

  const openEditModal = (item) => {
    const dayPart = item.dueDate ? parseInt(item.dueDate.split('-')[2], 10) : 1;
    setEditModalItem(item);
    setEditTitle(item.title);
    setEditAmount(String(item.totalAmount));
    setEditDayInput(String(dayPart));
    setEditNote(item.note || '');
    setEditCategory(item.category);
  };

  const handleSaveEditRequest = () => {
    if (!editModalItem) return;

    const cleanTitle = editTitle.trim();
    const newTotal = parseFloat(editAmount.replace(',', '.'));
    const newDay = parseInt(editDayInput, 10);

    if (!cleanTitle || isNaN(newTotal) || newTotal <= 0) {
      Alert.alert('Eksik Bilgi', 'Lütfen geçerli bir ödeme adı ve tutar girin.');
      return;
    }

    const validDay =
      !isNaN(newDay) && newDay >= 1 && newDay <= 31
        ? newDay
        : parseInt(editModalItem.dueDate.split('-')[2], 10);

    const matchingOtherItems = payments.filter((p) => {
      if (p.id === editModalItem.id) return false;
      const sameSeries = editModalItem.seriesId && p.seriesId === editModalItem.seriesId;
      const sameName = p.title.trim().toLowerCase() === editModalItem.title.trim().toLowerCase();
      return (sameSeries || sameName) && p.dueDate >= editModalItem.dueDate;
    });

    const editPayload = {
      targetItem: editModalItem,
      cleanTitle,
      newTotal,
      validDay,
      editNote: editNote.trim(),
      editCategory,
      otherCount: matchingOtherItems.length,
    };

    setEditModalItem(null);

    if (matchingOtherItems.length > 0) {
      setCascadeConfirmData(editPayload);
    } else {
      applyEditChanges(editPayload, false);
    }
  };

  const applyEditChanges = (payload, applyToOtherMonths) => {
    const { targetItem, cleanTitle, newTotal, validDay, editNote, editCategory } = payload;
    const stamp = nowStampTR();

    setPayments((prev) =>
      prev.map((p) => {
        const isCurrent = p.id === targetItem.id;
        const sameSeries = targetItem.seriesId && p.seriesId === targetItem.seriesId;
        const sameName = p.title.trim().toLowerCase() === targetItem.title.trim().toLowerCase();
        const isFutureSibling =
          applyToOtherMonths && !isCurrent && (sameSeries || sameName) && p.dueDate >= targetItem.dueDate;

        if (!isCurrent && !isFutureSibling) return p;

        const [yStr, mStr] = p.dueDate.split('-');
        const updatedDueDate = buildClampedYMD(parseInt(yStr, 10), parseInt(mStr, 10) - 1, validDay);
        const prevHist = Array.isArray(p.history) ? p.history : [];

        if (p.isPaid) {
          return {
            ...p,
            title: cleanTitle,
            note: editNote,
            totalAmount: newTotal,
            paidAmount: newTotal,
            remainingAmount: 0,
            dueDate: updatedDueDate,
            category: editCategory,
            history: [...prevHist, `${stamp} • Düzenlendi (${newTotal.toFixed(0)} ₺)`],
          };
        }

        const alreadyPaidPart = p.paidAmount || 0;
        const updatedRemaining = Math.max(0, newTotal - alreadyPaidPart);

        return {
          ...p,
          title: cleanTitle,
          note: editNote,
          totalAmount: newTotal,
          remainingAmount: updatedRemaining,
          isPaid: updatedRemaining === 0,
          dueDate: updatedDueDate,
          category: editCategory,
          history: [...prevHist, `${stamp} • Düzenlendi (${newTotal.toFixed(0)} ₺)`],
        };
      })
    );

    setCascadeConfirmData(null);
  };

  const handleTogglePaid = (item) => {
    const stamp = nowStampTR();
    if (expandedCardId === item.id) {
      setExpandedCardId(null);
    }
    setPayments((prev) =>
      prev.map((p) => {
        if (p.id !== item.id) return p;
        const prevHist = Array.isArray(p.history) ? p.history : [];

        if (p.isPaid) {
          return {
            ...p,
            isPaid: false,
            remainingAmount: p.totalAmount,
            paidAmount: 0,
            history: [...prevHist, `${stamp} • Ödeme geri alındı`],
          };
        }

        const settledAmt = p.remainingAmount > 0 ? p.remainingAmount : p.totalAmount;
        return {
          ...p,
          isPaid: true,
          remainingAmount: 0,
          paidAmount: p.totalAmount,
          history: [...prevHist, `${stamp} • ${settledAmt.toFixed(0)} ₺ ödendi`],
        };
      })
    );
  };

  const handleConfirmPartial = () => {
    if (!partialModalItem) return;
    const paidVal = parseFloat(partialAmountInput.replace(',', '.'));
    if (isNaN(paidVal) || paidVal <= 0) {
      Alert.alert('Geçersiz Tutar', 'Lütfen ödenen tutarı girin.');
      return;
    }

    const stamp = nowStampTR();

    if (paidVal >= partialModalItem.remainingAmount) {
      setPayments((prev) =>
        prev.map((p) => {
          if (p.id !== partialModalItem.id) return p;
          const prevHist = Array.isArray(p.history) ? p.history : [];
          return {
            ...p,
            isPaid: true,
            remainingAmount: 0,
            paidAmount: p.totalAmount,
            history: [...prevHist, `${stamp} • ${paidVal.toFixed(0)} ₺ ödendi (Tamamlandı)`],
          };
        })
      );
      setExpandedCardId(null);
      setPartialModalItem(null);
      setPartialAmountInput('');
      return;
    }

    setPayments((prev) =>
      prev.map((p) => {
        if (p.id !== partialModalItem.id) return p;
        const nextRem = Math.max(0, p.remainingAmount - paidVal);
        const prevHist = Array.isArray(p.history) ? p.history : [];
        return {
          ...p,
          remainingAmount: nextRem,
          paidAmount: (p.paidAmount || 0) + paidVal,
          isPaid: nextRem === 0,
          history: [...prevHist, `${stamp} • ${paidVal.toFixed(0)} ₺ kısmi ödeme`],
        };
      })
    );
    setPartialModalItem(null);
    setPartialAmountInput('');
  };

  const handlePostponeNextMonth = (item) => {
    const [y, m, d] = item.dueDate.split('-').map(Number);
    const updatedDue = buildClampedYMD(y, m, d || 1);
    const stamp = nowStampTR();

    setPayments((prev) =>
      prev.map((p) => {
        if (p.id !== item.id) return p;
        const prevHist = Array.isArray(p.history) ? p.history : [];
        return {
          ...p,
          dueDate: updatedDue,
          isPaid: false,
          history: [...prevHist, `${stamp} • ${formatDisplayDate(updatedDue)} tarihine ertelendi`],
        };
      })
    );
    setExpandedCardId(null);
    setPostponeModalItem(null);
    setCustomDateInput('');
  };

  const handlePostponeCustomDate = () => {
    if (!postponeModalItem) return;
    const match = customDateInput.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (!match) {
      Alert.alert('Tarih Formatı', 'Lütfen tarihi GG.AA.YYYY formatında girin (Örn: 25.01.2027).');
      return;
    }
    const d = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    const y = parseInt(match[3], 10);
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
      Alert.alert('Geçersiz Tarih', 'Lütfen geçerli bir tarih girin.');
      return;
    }
    const targetYmd = toYMD(y, m - 1, d);
    const stamp = nowStampTR();

    setPayments((prev) =>
      prev.map((p) => {
        if (p.id !== postponeModalItem.id) return p;
        const prevHist = Array.isArray(p.history) ? p.history : [];
        return {
          ...p,
          dueDate: targetYmd,
          isPaid: false,
          history: [...prevHist, `${stamp} • ${formatDisplayDate(targetYmd)} tarihine ertelendi`],
        };
      })
    );
    setExpandedCardId(null);
    setPostponeModalItem(null);
    setCustomDateInput('');
  };

  const handleDelete = (id) => {
    if (expandedCardId === id) {
      setExpandedCardId(null);
    }
    setPayments((prev) => prev.filter((item) => item.id !== id));
  };

  const monthPayments = useMemo(() => {
    const prefix = `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`;
    return payments.filter((p) => p.dueDate && p.dueDate.startsWith(prefix));
  }, [payments, selectedYear, selectedMonth]);

  const filteredMonthPayments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthPayments.filter((p) => {
      const matchesQuery =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.category && p.category.toLowerCase().includes(q)) ||
        (p.note && p.note.toLowerCase().includes(q));

      if (!matchesQuery) return false;
      if (statusFilter === 'pending') return !p.isPaid && p.remainingAmount > 0;
      if (statusFilter === 'paid') return p.isPaid || p.remainingAmount === 0;
      return true;
    });
  }, [monthPayments, searchQuery, statusFilter]);

  const paidItems = useMemo(
    () =>
      filteredMonthPayments
        .filter((p) => p.isPaid || p.remainingAmount === 0)
        .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [filteredMonthPayments]
  );

  const upcomingItems = useMemo(() => {
    return filteredMonthPayments
      .filter((p) => !p.isPaid && p.remainingAmount > 0)
      .sort((a, b) => {
        const diffA = getDaysDiffFromToday(a.dueDate);
        const diffB = getDaysDiffFromToday(b.dueDate);
        if (diffA !== diffB) return diffA - diffB;
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [filteredMonthPayments]);

  const monthPaidTotal = useMemo(
    () =>
      monthPayments
        .filter((p) => p.isPaid || p.remainingAmount === 0)
        .reduce((acc, item) => acc + (item.paidAmount || item.totalAmount), 0),
    [monthPayments]
  );

  const monthRemainingDebtTotal = useMemo(
    () =>
      monthPayments
        .filter((p) => !p.isPaid && p.remainingAmount > 0)
        .reduce((acc, item) => acc + item.remainingAmount, 0),
    [monthPayments]
  );

  const paidTotal = useMemo(
    () => paidItems.reduce((acc, item) => acc + (item.paidAmount || item.totalAmount), 0),
    [paidItems]
  );

  const remainingTotal = useMemo(
    () => upcomingItems.reduce((acc, item) => acc + item.remainingAmount, 0),
    [upcomingItems]
  );

  const grandTotal = monthPaidTotal + monthRemainingDebtTotal;
  const totalMonthlyIncome = salaryIncome + extraIncome + customIncomeAmount;
  const remainingBalance = totalMonthlyIncome - grandTotal;
  const limitRatio = expenseLimit > 0 ? Math.min(100, Math.round((grandTotal / expenseLimit) * 100)) : 0;

  const reminderItems = useMemo(() => {
    return monthPayments
      .filter((p) => !p.isPaid && p.remainingAmount > 0)
      .map((item) => {
        const diff = getDaysDiffFromToday(item.dueDate);
        if (diff <= 0) return { item, tag: 'SON GÜN', tone: 'danger' };
        if (diff === 3) return { item, tag: '3 gün kaldı', tone: 'warn' };
        if (diff === 7) return { item, tag: '7 gün kaldı', tone: 'info' };
        return null;
      })
      .filter(Boolean);
  }, [monthPayments]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(selectedYear, selectedMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(selectedYear, selectedMonth + 1, 0).getDate();
    const cells = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({ empty: true, key: `e-${i}` });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = toYMD(selectedYear, selectedMonth, d);
      const dayItems = monthPayments.filter((p) => p.dueDate === ymd);
      cells.push({
        empty: false,
        day: d,
        ymd,
        items: dayItems,
        key: `d-${d}`,
      });
    }
    return cells;
  }, [selectedYear, selectedMonth, monthPayments]);

  const selectedDayPayments = useMemo(() => {
    const ymd = toYMD(selectedYear, selectedMonth, selectedDay);
    return monthPayments.filter((p) => p.dueDate === ymd);
  }, [monthPayments, selectedYear, selectedMonth, selectedDay]);

  const categoryBreakdown = useMemo(() => {
    return categories
      .map((cat) => {
        const total = monthPayments
          .filter((p) => p.category === cat.name)
          .reduce((s, x) => s + x.totalAmount, 0);
        const pct = grandTotal > 0 ? Math.round((total / grandTotal) * 100) : 0;
        return { ...cat, total, pct };
      })
      .sort((a, b) => b.total - a.total);
  }, [monthPayments, grandTotal, categories]);

  const renderPaymentRow = (item, isPaidSection) => {
    const diff = getDaysDiffFromToday(item.dueDate);
    const hasPartial = !isPaidSection && item.remainingAmount < item.totalAmount;
    const catColor = getCategoryColor(item.category);
    const isExpanded = expandedCardId === item.id;
    const paidRatio =
      item.totalAmount > 0
        ? Math.min(1, Math.max(0, (item.totalAmount - item.remainingAmount) / item.totalAmount))
        : 0;

    return (
      <View
        key={item.id}
        style={[
          styles.compactCard,
          isExpanded && styles.compactCardExpanded,
        ]}
      >
        <TouchableOpacity
          style={styles.compactRow}
          activeOpacity={0.75}
          onPress={() => setExpandedCardId(isExpanded ? null : item.id)}
        >
          <View style={styles.compactLeft}>
            <View style={[styles.catIndicatorBar, { backgroundColor: isPaidSection ? '#22c55e' : catColor }]} />
            <View style={styles.compactTitleWrap}>
              <Text
                numberOfLines={1}
                style={[styles.compactTitle, isPaidSection && styles.textStrike]}
              >
                {item.title}
              </Text>
              <Text numberOfLines={1} style={styles.compactMeta}>
                {item.category}
                {item.paymentType === 'installment' && item.installmentTotal
                  ? ` • ${fmtCount(item.installmentIndex)}/${fmtCount(item.installmentTotal)}`
                  : ''}
              </Text>
            </View>
          </View>

          <View style={styles.compactRight}>
            <Text style={[styles.compactAmount, isPaidSection && styles.textMuted]}>
              {fmtMoney(isPaidSection ? item.paidAmount || item.totalAmount : item.remainingAmount)}
            </Text>

            {isPaidSection ? (
              <Text style={styles.paidChip}>Ödendi</Text>
            ) : (
              <Text
                style={[
                  styles.daysPill,
                  diff <= 0
                    ? styles.daysPillUrgent
                    : diff <= 5
                    ? styles.daysPillSoon
                    : styles.daysPillNormal,
                ]}
              >
                {formatRemainingDaysLabel(item.dueDate)}
              </Text>
            )}
          </View>
        </TouchableOpacity>

        {isExpanded && (
          <View style={styles.expandedBody}>
            <View style={styles.expandedInfoRow}>
              <Text style={styles.expandedInfoText}>
                Vade: {hideAmounts ? '***' : formatDisplayDate(item.dueDate)}
              </Text>
              {hasPartial ? (
                <Text style={styles.partialText}>
                  {fmtMoney(item.paidAmount)} / {fmtMoney(item.totalAmount)}
                </Text>
              ) : (
                <Text style={styles.expandedInfoText}>Toplam: {fmtMoney(item.totalAmount)}</Text>
              )}
            </View>

            {hasPartial && (
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.round(paidRatio * 100)}%` }]} />
              </View>
            )}

            {item.note ? <Text style={styles.noteText}>Not: {item.note}</Text> : null}

            <View style={styles.txActions}>
              <TouchableOpacity
                style={[styles.miniBtn, isPaidSection ? styles.miniBtnNeutral : styles.miniBtnSuccess]}
                onPress={() => handleTogglePaid(item)}
              >
                <Text style={[styles.miniBtnText, isPaidSection && styles.miniBtnTextDark]}>
                  {isPaidSection ? 'Geri Al' : 'Ödendi'}
                </Text>
              </TouchableOpacity>

              {!isPaidSection && (
                <>
                  <TouchableOpacity
                    style={[styles.miniBtn, styles.miniBtnNeutral]}
                    onPress={() => {
                      setPartialModalItem(item);
                      setPartialAmountInput('');
                    }}
                  >
                    <Text style={[styles.miniBtnText, styles.miniBtnTextDark]}>Kısmi</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.miniBtn, styles.miniBtnNeutral]}
                    onPress={() => {
                      setPostponeModalItem(item);
                      setCustomDateInput('');
                    }}
                  >
                    <Text style={[styles.miniBtnText, styles.miniBtnTextDark]}>Ertele</Text>
                  </TouchableOpacity>
                </>
              )}

              <TouchableOpacity
                style={[styles.miniBtn, styles.miniBtnEdit]}
                onPress={() => openEditModal(item)}
              >
                <Text style={styles.miniBtnEditText}>Düzenle</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.miniBtn, styles.miniBtnNeutral]}
                onPress={() => setDetailModalItem(item)}
              >
                <Text style={[styles.miniBtnText, styles.miniBtnTextDark]}>Geçmiş</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => handleDelete(item.id)} style={styles.deletePad}>
                <Text style={styles.deleteTxt}>Sil</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style={resolvedDark ? 'light' : 'dark'} />

      <View style={styles.topBar}>
        <View>
          <Text style={styles.brandTitle}>Ödeme Takip</Text>
          <TouchableOpacity onPress={() => setPaywallVisible(true)}>
            <Text style={styles.planCaption}>
              {isPremium
                ? 'Premium Aktif'
                : `Ücretsiz Plan • ${fmtCount(uniqueSeriesCount)}/${FREE_LIMIT} kayıt`}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.topRightIcons}>
          <TouchableOpacity
            style={[styles.iconBtn, hideAmounts && styles.starBtnActive]}
            onPress={() => setHideAmounts((prev) => !prev)}
          >
            <Text style={[styles.iconBtnText, hideAmounts && styles.starBtnTextActive]}>
              {hideAmounts ? '★ Açık' : '☆ ***'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.iconBtn}
            onPress={() => setSettingsModalVisible(true)}
          >
            <Text style={styles.iconBtnText}>Ayarlar</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.addCircleBtn} onPress={openAddModal}>
            <Text style={styles.addCircleText}>+</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.monthSwitcher}>
        <TouchableOpacity style={styles.monthSideBtn} onPress={() => shiftMonth(-1)}>
          <Text style={styles.monthSideText}>‹ {MONTHS_TR[(selectedMonth + 11) % 12]}</Text>
        </TouchableOpacity>

        <View style={styles.monthActivePill}>
          <Text style={styles.monthActiveText}>
            {MONTHS_TR[selectedMonth]} {hideAmounts ? '****' : selectedYear}
          </Text>
        </View>

        <TouchableOpacity style={styles.monthSideBtn} onPress={() => shiftMonth(1)}>
          <Text style={styles.monthSideText}>{MONTHS_TR[(selectedMonth + 1) % 12]} ›</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
        {reminderItems.length > 0 && (
          <View style={styles.alertStrip}>
            <Text style={styles.alertStripTitle}>Yaklaşan ve Bugünkü Ödemeler</Text>
            {reminderItems.map(({ item, tag }) => (
              <Text key={item.id} style={styles.alertStripLine}>
                • {item.title} — {hideAmounts ? '***' : tag} ({fmtMoney(item.remainingAmount)})
              </Text>
            ))}
          </View>
        )}

        {activeTab === 'gider' && (
          <>
            <View style={styles.heroSummaryRow}>
              <View style={styles.heroPaidCard}>
                <Text style={styles.heroPaidLabel}>Ödenen</Text>
                <Text style={styles.heroPaidVal}>{fmtMoney(paidTotal)}</Text>
                <Text style={styles.heroSubGreen}>{fmtCount(paidItems.length)} ödeme</Text>
              </View>

              <View style={styles.heroPendingCard}>
                <Text style={styles.heroPendingLabel}>Bekleyen</Text>
                <Text style={styles.heroPendingVal}>{fmtMoney(remainingTotal)}</Text>
                <Text style={styles.heroSubBlue}>{fmtCount(upcomingItems.length)} ödeme</Text>
              </View>
            </View>

            <View style={styles.filterBox}>
              <TextInput
                style={styles.searchInput}
                placeholder="Ödeme, kategori veya not ara..."
                placeholderTextColor={theme.textMuted}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              <View style={styles.filterRow}>
                {[
                  { key: 'all', label: 'Tümü' },
                  { key: 'pending', label: 'Bekleyen' },
                  { key: 'paid', label: 'Ödenen' },
                ].map((f) => {
                  const active = statusFilter === f.key;
                  return (
                    <TouchableOpacity
                      key={f.key}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                      onPress={() => setStatusFilter(f.key)}
                    >
                      <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                        {f.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={styles.upcomingContainer}>
              <View style={styles.blockHeaderRow}>
                <Text style={styles.blockTitle}>Ödeme Bekleyenler</Text>
                <Text style={styles.blockBadge}>{fmtCount(upcomingItems.length)}</Text>
              </View>

              {upcomingItems.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyBoxText}>
                    Bu ay ve filtrede bekleyen ödeme yok. Sağ üstteki "+" ile yeni ödeme ekleyebilirsin.
                  </Text>
                </View>
              ) : (
                upcomingItems.map((item) => renderPaymentRow(item, false))
              )}

              <View style={styles.footerTotalsCard}>
                <View>
                  <Text style={styles.footerTotalTitle}>Aylık Toplam Gider</Text>
                  <Text style={styles.footerTotalVal}>{fmtMoney(grandTotal)}</Text>
                </View>
                <View style={styles.alignEnd}>
                  <Text style={styles.footerTotalTitle}>Kalan Gider</Text>
                  <Text style={styles.footerKalanVal}>{fmtMoney(monthRemainingDebtTotal)}</Text>
                </View>
              </View>
            </View>

            {paidItems.length > 0 && (
              <View style={styles.paidListSection}>
                <View style={styles.blockHeaderRow}>
                  <Text style={styles.sectionTitle}>Tamamlanan Ödemeler</Text>
                  <Text style={styles.paidCountBadge}>{fmtCount(paidItems.length)}</Text>
                </View>
                {paidItems.map((item) => renderPaymentRow(item, true))}
                <View style={styles.paidSubtotalRow}>
                  <Text style={styles.paidSubtotalLabel}>Ödenenler Toplamı</Text>
                  <Text style={styles.paidSubtotalVal}>{fmtMoney(paidTotal)}</Text>
                </View>
              </View>
            )}
          </>
        )}

        {activeTab === 'takvim' && (
          <View style={styles.calendarCard}>
            <Text style={styles.sectionTitle}>Ödeme Takvimi</Text>

            <View style={styles.weekHeader}>
              {DAYS_TR.map((dName) => (
                <Text key={dName} style={styles.weekDayText}>
                  {dName}
                </Text>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {calendarCells.map((cell) => {
                if (cell.empty) {
                  return <View key={cell.key} style={styles.dayCellEmpty} />;
                }
                const isSelected = cell.day === selectedDay;
                return (
                  <TouchableOpacity
                    key={cell.key}
                    style={[styles.dayCell, isSelected && styles.dayCellSelected]}
                    onPress={() => {
                      setSelectedDay(cell.day);
                      setExpandedCardId(null);
                    }}
                  >
                    <Text style={[styles.dayNum, isSelected && styles.dayNumSelected]}>
                      {hideAmounts ? '*' : cell.day}
                    </Text>
                    <View style={styles.dotsRow}>
                      {cell.items.slice(0, 3).map((p) => (
                        <View
                          key={p.id}
                          style={[
                            styles.dot,
                            { backgroundColor: isSelected ? '#ffffff' : getCategoryColor(p.category) },
                          ]}
                        />
                      ))}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.selectedDayBox}>
              <Text style={styles.selectedDayTitle}>
                {hideAmounts ? '***' : selectedDay} {MONTHS_TR[selectedMonth]}{' '}
                {hideAmounts ? '****' : selectedYear}
              </Text>

              {selectedDayPayments.length === 0 ? (
                <Text style={styles.mutedHint}>Bu gün için ödeme kaydı yok.</Text>
              ) : (
                selectedDayPayments.map((p) =>
                  renderPaymentRow(p, p.isPaid || p.remainingAmount === 0)
                )
              )}
            </View>

            <View style={styles.monthSplitSection}>
              <Text style={styles.sectionTitle}>
                {MONTHS_TR[selectedMonth]} Ayı Özeti
              </Text>

              <View style={styles.splitRowCard}>
                <View style={styles.splitLeftDotWrap}>
                  <View style={[styles.splitDot, { backgroundColor: '#ef4444' }]} />
                  <Text style={styles.splitRowLabel}>Bu Ayki Borç (Kalan)</Text>
                </View>
                <Text style={styles.splitDebtVal}>{fmtMoney(monthRemainingDebtTotal)}</Text>
              </View>

              <View style={styles.splitRowCard}>
                <View style={styles.splitLeftDotWrap}>
                  <View style={[styles.splitDot, { backgroundColor: '#22c55e' }]} />
                  <Text style={styles.splitRowLabel}>Bu Ayki Ödenen</Text>
                </View>
                <Text style={styles.splitPaidVal}>{fmtMoney(monthPaidTotal)}</Text>
              </View>

              <View style={styles.splitRowCard}>
                <View style={styles.splitLeftDotWrap}>
                  <View style={[styles.splitDot, { backgroundColor: '#3b82f6' }]} />
                  <Text style={styles.splitRowLabel}>Bu Ayki Gelir</Text>
                </View>
                <Text style={styles.splitIncomeVal}>{fmtMoney(totalMonthlyIncome)}</Text>
              </View>
            </View>
          </View>
        )}

        {activeTab === 'analiz' && (
          <View style={styles.analysisWrap}>
            <View style={styles.balanceCard}>
              <Text style={styles.balanceCardTitle}>Aylık Gelir & Gider Özeti</Text>

              <View style={styles.balanceMetrics}>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Toplam Gelir</Text>
                  <Text style={styles.metricIncome}>{fmtMoney(totalMonthlyIncome)}</Text>
                </View>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Gider</Text>
                  <Text style={styles.metricExpense}>{fmtMoney(grandTotal)}</Text>
                </View>
                <View style={styles.metricBox}>
                  <Text style={styles.metricLabel}>Kalan</Text>
                  <Text
                    style={[
                      styles.metricNet,
                      remainingBalance < 0 && styles.metricExpense,
                    ]}
                  >
                    {fmtMoney(remainingBalance)}
                  </Text>
                </View>
              </View>

              <View style={styles.incomeLinesBox}>
                <View style={styles.incomeLineRow}>
                  <Text style={styles.incomeLineLabel}>Maaş</Text>
                  <Text style={styles.incomeLineVal}>{fmtMoney(salaryIncome)}</Text>
                </View>
                <View style={styles.incomeLineRow}>
                  <Text style={styles.incomeLineLabel}>Ek Gelir</Text>
                  <Text style={styles.incomeLineVal}>{fmtMoney(extraIncome)}</Text>
                </View>
                {(customIncomeLabel.trim() || customIncomeAmount > 0) && (
                  <View style={styles.incomeLineRow}>
                    <Text style={styles.incomeLineLabel}>
                      {customIncomeLabel.trim() || 'Özel Gelir'}
                    </Text>
                    <Text style={styles.incomeLineVal}>{fmtMoney(customIncomeAmount)}</Text>
                  </View>
                )}
              </View>

              {expenseLimit > 0 && (
                <View style={styles.limitBox}>
                  <View style={styles.limitHeader}>
                    <Text style={styles.limitTitle}>
                      Gider Limiti: {fmtMoney(grandTotal)} / {fmtMoney(expenseLimit)}
                    </Text>
                    <Text
                      style={[
                        styles.limitPct,
                        limitRatio >= 100 && styles.metricExpense,
                      ]}
                    >
                      {hideAmounts ? '***' : `%${limitRatio}`}
                    </Text>
                  </View>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        {
                          width: `${limitRatio}%`,
                          backgroundColor: limitRatio >= 100 ? '#dc2626' : '#2563eb',
                        },
                      ]}
                    />
                  </View>
                </View>
              )}

              <TouchableOpacity
                style={styles.incomeBtn}
                onPress={() => {
                  setSalaryInput(salaryIncome > 0 ? String(salaryIncome) : '');
                  setExtraInput(extraIncome > 0 ? String(extraIncome) : '');
                  setCustomLabelInput(customIncomeLabel || '');
                  setCustomAmountInput(customIncomeAmount > 0 ? String(customIncomeAmount) : '');
                  setLimitInput(expenseLimit > 0 ? String(expenseLimit) : '');
                  setIncomeModalVisible(true);
                }}
              >
                <Text style={styles.incomeBtnText}>Gelirleri ve Limiti Düzenle</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.mapCard}>
              <Text style={styles.sectionTitle}>Para Haritası (Kategori Dağılımı)</Text>

              <View style={styles.stackedBar}>
                {categoryBreakdown
                  .filter((c) => c.total > 0)
                  .map((c) => (
                    <View
                      key={c.name}
                      style={{
                        flex: Math.max(c.total, 1),
                        backgroundColor: c.color,
                        height: 14,
                      }}
                    />
                  ))}
              </View>

              {categoryBreakdown.map((c) => (
                <View key={c.name} style={styles.mapRow}>
                  <View style={styles.mapLeft}>
                    <View style={[styles.catDot, { backgroundColor: c.color }]} />
                    <Text style={styles.mapCatName}>{c.name}</Text>
                  </View>
                  <View style={styles.mapRight}>
                    <Text style={styles.mapPct}>{hideAmounts ? '***' : `%${c.pct}`}</Text>
                    <Text style={styles.mapAmt}>{fmtMoney(c.total)}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      <View style={styles.bottomNav}>
        <TouchableOpacity
          style={[styles.navItem, activeTab === 'gider' && styles.navItemActive]}
          onPress={() => setActiveTab('gider')}
        >
          <Text style={[styles.navText, activeTab === 'gider' && styles.navTextActive]}>Gider</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navItem, activeTab === 'takvim' && styles.navItemActive]}
          onPress={() => setActiveTab('takvim')}
        >
          <Text style={[styles.navText, activeTab === 'takvim' && styles.navTextActive]}>Takvim</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.navItem, activeTab === 'analiz' && styles.navItemActive]}
          onPress={() => setActiveTab('analiz')}
        >
          <Text style={[styles.navText, activeTab === 'analiz' && styles.navTextActive]}>Analiz</Text>
        </TouchableOpacity>
      </View>

      {/* GELİR & GİDER LİMİTİ MODALI */}
      <Modal visible={incomeModalVisible} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Gelir ve Limit Ayarları</Text>

            <View style={styles.rowGap}>
              <View style={styles.flex1}>
                <Text style={styles.modalLabel}>Maaş (₺)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="0"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="decimal-pad"
                  value={salaryInput}
                  onChangeText={setSalaryInput}
                />
              </View>

              <View style={styles.flex1}>
                <Text style={styles.modalLabel}>Ek Gelir (₺)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="0"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="decimal-pad"
                  value={extraInput}
                  onChangeText={setExtraInput}
                />
              </View>
            </View>

            <Text style={styles.modalLabel}>Özel Gelir Kategorisi (İsteğe bağlı)</Text>
            <View style={styles.rowGap}>
              <TextInput
                style={[styles.input, styles.flex1]}
                placeholder="Kategori adı (Örn: Prim)"
                placeholderTextColor={theme.textMuted}
                value={customLabelInput}
                onChangeText={setCustomLabelInput}
              />
              <TextInput
                style={[styles.input, styles.flex1]}
                placeholder="Tutar (₺)"
                placeholderTextColor={theme.textMuted}
                keyboardType="decimal-pad"
                value={customAmountInput}
                onChangeText={setCustomAmountInput}
              />
            </View>

            <Text style={styles.modalLabel}>Aylık Hedef Gider Limiti (₺ — İsteğe bağlı)</Text>
            <TextInput
              style={styles.input}
              placeholder="Örn: 35000"
              placeholderTextColor={theme.textMuted}
              keyboardType="decimal-pad"
              value={limitInput}
              onChangeText={setLimitInput}
            />

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => {
                setSalaryIncome(parsePositiveNum(salaryInput));
                setExtraIncome(parsePositiveNum(extraInput));
                setCustomIncomeLabel(customLabelInput.trim());
                setCustomIncomeAmount(parsePositiveNum(customAmountInput));
                setExpenseLimit(parsePositiveNum(limitInput));
                setIncomeModalVisible(false);
              }}
            >
              <Text style={styles.primaryBtnText}>Kaydet</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setIncomeModalVisible(false)}>
              <Text style={styles.cancelBtnText}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* YENİ ÖDEME EKLEME MODALI */}
      <Modal visible={addModalVisible} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Yeni Ödeme Ekle</Text>

            <Text style={styles.modalLabel}>Hızlı Şablonlar</Text>
            <View style={styles.chipWrap}>
              {QUICK_TEMPLATES.map((tpl) => (
                <TouchableOpacity
                  key={tpl.label}
                  style={styles.tplChip}
                  onPress={() => applyQuickTemplate(tpl)}
                >
                  <Text style={styles.tplChipText}>{tpl.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <TextInput
              style={styles.input}
              placeholder="Ödeme adı (Örn: Garanti Kart, Konut Kredisi)"
              placeholderTextColor={theme.textMuted}
              value={title}
              onChangeText={setTitle}
            />

            <View style={styles.rowGap}>
              <TextInput
                style={[styles.input, styles.flex1]}
                placeholder="Tutar (₺)"
                placeholderTextColor={theme.textMuted}
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={setAmount}
              />
              <TextInput
                style={[styles.input, styles.flex1]}
                placeholder="Ayın günü (1-31)"
                placeholderTextColor={theme.textMuted}
                keyboardType="number-pad"
                maxLength={2}
                value={dueDayInput}
                onChangeText={setDueDayInput}
              />
            </View>

            <TextInput
              style={styles.input}
              placeholder="Not (İsteğe bağlı: banka, IBAN vb.)"
              placeholderTextColor={theme.textMuted}
              value={note}
              onChangeText={setNote}
            />

            <Text style={styles.modalLabel}>Ödeme Türü</Text>
            <View style={styles.chipWrap}>
              {PAYMENT_TYPES.map((t) => {
                const active = paymentType === t.key;
                return (
                  <TouchableOpacity
                    key={t.key}
                    style={[styles.chip, active && styles.chipActive]}
                    onPress={() => setPaymentType(t.key)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{t.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {paymentType === 'installment' && (
              <TextInput
                style={styles.input}
                placeholder="Taksit sayısı (Örn: 6)"
                placeholderTextColor={theme.textMuted}
                keyboardType="number-pad"
                value={installmentsLeft}
                onChangeText={setInstallmentsLeft}
              />
            )}

            <Text style={styles.modalLabel}>Kategori</Text>
            <View style={styles.chipWrap}>
              {categories.map((c) => {
                const active = category === c.name;
                return (
                  <TouchableOpacity
                    key={c.name}
                    style={[styles.chip, active && { backgroundColor: c.color }]}
                    onPress={() => setCategory(c.name)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.name}</Text>
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                style={styles.addCatChip}
                onPress={() => openNewCategoryModal('add')}
              >
                <Text style={styles.addCatChipText}>+ Kategori</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleCreatePayment}>
              <Text style={styles.primaryBtnText}>Kaydet</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setAddModalVisible(false)}>
              <Text style={styles.cancelBtnText}>Vazgeç</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ÖDEME DETAY & GEÇMİŞ MODALI */}
      <Modal visible={!!detailModalItem} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{detailModalItem?.title}</Text>
            {detailModalItem && (
              <>
                <Text style={styles.modalSub}>
                  Kategori: {detailModalItem.category} • Vade:{' '}
                  {hideAmounts ? '***' : formatDisplayDate(detailModalItem.dueDate)}
                </Text>
                <Text style={styles.modalSub}>
                  Toplam: {fmtMoney(detailModalItem.totalAmount)} • Kalan:{' '}
                  {fmtMoney(detailModalItem.remainingAmount)}
                </Text>
                {detailModalItem.note ? (
                  <Text style={styles.modalSub}>Not: {detailModalItem.note}</Text>
                ) : null}

                <Text style={styles.modalLabel}>İşlem Geçmişi</Text>
                <ScrollView style={styles.historyScroll}>
                  {(detailModalItem.history || []).length === 0 ? (
                    <Text style={styles.mutedHint}>Henüz işlem kaydı yok.</Text>
                  ) : (
                    (detailModalItem.history || []).map((entry, idx) => (
                      <Text key={`${entry}-${idx}`} style={styles.historyItem}>
                        • {entry}
                      </Text>
                    ))
                  )}
                </ScrollView>
              </>
            )}

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => {
                const itemToEdit = detailModalItem;
                setDetailModalItem(null);
                if (itemToEdit) openEditModal(itemToEdit);
              }}
            >
              <Text style={styles.primaryBtnText}>Düzenle</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setDetailModalItem(null)}>
              <Text style={styles.cancelBtnText}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ÖZEL KATEGORİ EKLEME MODALI */}
      <Modal visible={categoryModalVisible} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Yeni Kategori Oluştur</Text>

            <TextInput
              style={styles.input}
              placeholder="Kategori adı (Örn: Market, Araç, Eğitim)"
              placeholderTextColor={theme.textMuted}
              value={newCategoryName}
              onChangeText={setNewCategoryName}
            />

            <Text style={styles.modalLabel}>Kategori Rengi</Text>
            <View style={styles.colorRow}>
              {COLOR_PALETTE.map((hex) => {
                const selected = newCategoryColor === hex;
                return (
                  <TouchableOpacity
                    key={hex}
                    style={[
                      styles.colorCircle,
                      { backgroundColor: hex },
                      selected && styles.colorCircleSelected,
                    ]}
                    onPress={() => setNewCategoryColor(hex)}
                  />
                );
              })}
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateCustomCategory}>
              <Text style={styles.primaryBtnText}>Kategoriyi Ekle</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setCategoryModalVisible(false)}
            >
              <Text style={styles.cancelBtnText}>Vazgeç</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* ÖDEME DÜZENLEME MODALI */}
      <Modal visible={!!editModalItem} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Ödemeyi Düzenle</Text>

            <Text style={styles.modalLabel}>Ödeme Adı</Text>
            <TextInput
              style={styles.input}
              placeholder="Ödeme adı"
              placeholderTextColor={theme.textMuted}
              value={editTitle}
              onChangeText={setEditTitle}
            />

            <View style={styles.rowGap}>
              <View style={styles.flex1}>
                <Text style={styles.modalLabel}>Tutar (₺)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Tutar"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="decimal-pad"
                  value={editAmount}
                  onChangeText={setEditAmount}
                />
              </View>

              <View style={styles.flex1}>
                <Text style={styles.modalLabel}>Ayın Günü (1-31)</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Gün"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="number-pad"
                  maxLength={2}
                  value={editDayInput}
                  onChangeText={setEditDayInput}
                />
              </View>
            </View>

            <Text style={styles.modalLabel}>Not</Text>
            <TextInput
              style={styles.input}
              placeholder="Not"
              placeholderTextColor={theme.textMuted}
              value={editNote}
              onChangeText={setEditNote}
            />

            <Text style={styles.modalLabel}>Kategori</Text>
            <View style={styles.chipWrap}>
              {categories.map((c) => {
                const active = editCategory === c.name;
                return (
                  <TouchableOpacity
                    key={c.name}
                    style={[styles.chip, active && { backgroundColor: c.color }]}
                    onPress={() => setEditCategory(c.name)}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.name}</Text>
                  </TouchableOpacity>
                );
              })}

              <TouchableOpacity
                style={styles.addCatChip}
                onPress={() => openNewCategoryModal('edit')}
              >
                <Text style={styles.addCatChipText}>+ Kategori</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleSaveEditRequest}>
              <Text style={styles.primaryBtnText}>Değişiklikleri Kaydet</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setEditModalItem(null)}>
              <Text style={styles.cancelBtnText}>Vazgeç</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* DİĞER AYLARDA DA UYGULANSIN MI ONAY MODALI */}
      <Modal visible={!!cascadeConfirmData} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Diğer Aylar Da Güncellensin mi?</Text>
            {cascadeConfirmData && (
              <Text style={styles.modalSub}>
                Sonraki aylarda bu ödemeye ait {cascadeConfirmData.otherCount} kayıt daha bulundu.
                Yaptığın düzenleme diğer aylar için de uygulansın mı?
              </Text>
            )}

            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => cascadeConfirmData && applyEditChanges(cascadeConfirmData, true)}
            >
              <Text style={styles.primaryBtnText}>Evet, Diğer Ayları Da Güncelle</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.darkBtn}
              onPress={() => cascadeConfirmData && applyEditChanges(cascadeConfirmData, false)}
            >
              <Text style={styles.primaryBtnText}>Hayır, Sadece Bu Ayı Güncelle</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setCascadeConfirmData(null)}>
              <Text style={styles.cancelBtnText}>İptal</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* KISMİ ÖDEME MODALI */}
      <Modal visible={!!partialModalItem} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Kısmi Ödeme</Text>
            {partialModalItem && (
              <Text style={styles.modalSub}>
                {partialModalItem.title} • Kalan: {fmtMoney(partialModalItem.remainingAmount)}
              </Text>
            )}
            <TextInput
              style={styles.input}
              placeholder="Ödenen tutar (₺)"
              placeholderTextColor={theme.textMuted}
              keyboardType="decimal-pad"
              value={partialAmountInput}
              onChangeText={setPartialAmountInput}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleConfirmPartial}>
              <Text style={styles.primaryBtnText}>Kısmi Ödemeyi Kaydet</Text>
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
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Ödemeyi Ertele</Text>
            {postponeModalItem && (
              <Text style={styles.modalSub}>
                {postponeModalItem.title} • {fmtMoney(postponeModalItem.remainingAmount)}
              </Text>
            )}
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => postponeModalItem && handlePostponeNextMonth(postponeModalItem)}
            >
              <Text style={styles.primaryBtnText}>Bir Sonraki Aya Ertele</Text>
            </TouchableOpacity>

            <Text style={styles.modalLabel}>Belirli Tarih (GG.AA.YYYY)</Text>
            <TextInput
              style={styles.input}
              placeholder="Örn: 25.01.2027"
              placeholderTextColor={theme.textMuted}
              value={customDateInput}
              onChangeText={setCustomDateInput}
            />
            <TouchableOpacity style={styles.darkBtn} onPress={handlePostponeCustomDate}>
              <Text style={styles.primaryBtnText}>Bu Tarihe Ertele</Text>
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

      {/* AYARLAR, TEMA SEÇİMİ VE YEDEKLEME MODALI */}
      <Modal visible={settingsModalVisible} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Ayarlar ve Tema</Text>

            <Text style={styles.modalLabel}>Görünüm Teması</Text>
            <View style={styles.filterRow}>
              {[
                { key: 'light', label: 'Açık' },
                { key: 'dark', label: 'Koyu' },
                { key: 'system', label: 'Sistem' },
              ].map((tm) => {
                const active = themeMode === tm.key;
                return (
                  <TouchableOpacity
                    key={tm.key}
                    style={[styles.filterPill, active && styles.filterPillActive]}
                    onPress={() => setThemeMode(tm.key)}
                  >
                    <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                      {tm.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={styles.modalSub}>
              Veriler cihazınızda yerel olarak saklanır. Yedek paylaşabilir veya geri yükleyebilirsiniz.
            </Text>

            <TouchableOpacity style={styles.primaryBtn} onPress={handleExportBackup}>
              <Text style={styles.primaryBtnText}>Yedeği Dışa Aktar / Paylaş</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.darkBtn}
              onPress={() => {
                setSettingsModalVisible(false);
                setImportModalVisible(true);
              }}
            >
              <Text style={styles.primaryBtnText}>Yedekten Geri Yükle</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.dangerBtn} onPress={handleResetAllData}>
              <Text style={styles.primaryBtnText}>Tüm Verileri Sıfırla</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelBtn} onPress={() => setSettingsModalVisible(false)}>
              <Text style={styles.cancelBtnText}>Kapat</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* YEDEK GERİ YÜKLEME MODALI */}
      <Modal visible={importModalVisible} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Yedek JSON Yapıştır</Text>
            <TextInput
              style={[styles.input, { height: 110, textAlignVertical: 'top' }]}
              multiline
              placeholder='{"payments":[...]}'
              placeholderTextColor={theme.textMuted}
              value={importJsonText}
              onChangeText={setImportJsonText}
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={handleImportBackup}>
              <Text style={styles.primaryBtnText}>Geri Yükle</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setImportModalVisible(false)}>
              <Text style={styles.cancelBtnText}>Vazgeç</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* PREMIUM MODALI */}
      <Modal visible={paywallVisible} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Premium Özellikler</Text>
            <Text style={styles.modalSub}>• Sınırsız ödeme, taksit ve kredi takibi</Text>
            <Text style={styles.modalSub}>• Reklamsız kullanım ve detaylı takvim/analiz</Text>
            <TouchableOpacity
              style={styles.successBtn}
              onPress={() => {
                setIsPremium(true);
                setPaywallVisible(false);
                Alert.alert('Bilgi', 'Test amaçlı Premium modu aktif edildi.');
              }}
            >
              <Text style={styles.primaryBtnText}>Premium'u Aktifleştir (Test)</Text>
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

function createStyles(t) {
  const cardShadow = Platform.select({
    ios: {
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: t.isDark ? 0.25 : 0.05,
      shadowRadius: 8,
    },
    android: {
      elevation: t.isDark ? 0 : 2,
    },
    default: {},
  });

  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: t.bg,
    },
    topBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 16,
      paddingTop: Platform.OS === 'android' ? (RNStatusBar.currentHeight || 24) + 12 : 14,
      paddingBottom: 8,
    },
    brandTitle: {
      fontSize: 20,
      fontWeight: '800',
      color: t.textPrimary,
      letterSpacing: -0.3,
    },
    planCaption: {
      fontSize: 12,
      fontWeight: '600',
      color: t.accent,
      marginTop: 1,
    },
    topRightIcons: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 7,
    },
    iconBtn: {
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 10,
    },
    starBtnActive: {
      backgroundColor: t.accentSoft,
      borderColor: t.accent,
    },
    iconBtnText: {
      fontSize: 12,
      fontWeight: '700',
      color: t.textPrimary,
    },
    starBtnTextActive: {
      color: t.accent,
    },
    addCircleBtn: {
      width: 36,
      height: 36,
      borderRadius: 12,
      backgroundColor: t.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    addCircleText: {
      color: '#ffffff',
      fontSize: 22,
      fontWeight: '700',
      lineHeight: 24,
    },
    monthSwitcher: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      paddingVertical: 8,
      paddingHorizontal: 16,
    },
    monthSideBtn: {
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 999,
    },
    monthSideText: {
      fontSize: 13,
      fontWeight: '600',
      color: t.textSecondary,
    },
    monthActivePill: {
      backgroundColor: t.activeMonthBg,
      paddingHorizontal: 18,
      paddingVertical: 7,
      borderRadius: 999,
    },
    monthActiveText: {
      color: '#ffffff',
      fontSize: 13,
      fontWeight: '700',
    },
    scrollBody: {
      paddingHorizontal: 14,
      paddingBottom: 24,
      gap: 12,
    },
    alertStrip: {
      backgroundColor: t.alertBg,
      borderWidth: 1,
      borderColor: t.alertBorder,
      borderRadius: 14,
      padding: 12,
      gap: 3,
    },
    alertStripTitle: {
      fontSize: 12,
      fontWeight: '800',
      color: t.alertTitle,
    },
    alertStripLine: {
      fontSize: 12,
      color: t.alertLine,
      fontWeight: '600',
    },
    heroSummaryRow: {
      flexDirection: 'row',
      gap: 10,
    },
    heroPaidCard: {
      flex: 1,
      backgroundColor: t.surface,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: t.borderGreen,
      ...cardShadow,
    },
    heroPendingCard: {
      flex: 1,
      backgroundColor: t.surface,
      borderRadius: 16,
      padding: 14,
      borderWidth: 1,
      borderColor: t.borderBlue,
      ...cardShadow,
    },
    heroPaidLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: '#22c55e',
    },
    heroPaidVal: {
      fontSize: 18,
      fontWeight: '800',
      color: t.textPrimary,
      marginTop: 4,
    },
    heroSubGreen: {
      fontSize: 11,
      fontWeight: '600',
      color: '#22c55e',
      marginTop: 2,
    },
    heroPendingLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: t.accent,
    },
    heroPendingVal: {
      fontSize: 18,
      fontWeight: '800',
      color: t.textPrimary,
      marginTop: 4,
    },
    heroSubBlue: {
      fontSize: 11,
      fontWeight: '600',
      color: t.accent,
      marginTop: 2,
    },
    filterBox: {
      backgroundColor: t.surface,
      borderRadius: 16,
      padding: 10,
      borderWidth: 1,
      borderColor: t.border,
      gap: 8,
      ...cardShadow,
    },
    searchInput: {
      backgroundColor: t.surfaceAlt,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 8,
      fontSize: 13,
      color: t.textPrimary,
    },
    filterRow: {
      flexDirection: 'row',
      gap: 6,
    },
    filterPill: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: 9,
      backgroundColor: t.pillInactive,
      alignItems: 'center',
    },
    filterPillActive: {
      backgroundColor: t.accent,
    },
    filterPillText: {
      fontSize: 12,
      fontWeight: '700',
      color: t.textSecondary,
    },
    filterPillTextActive: {
      color: '#ffffff',
    },
    upcomingContainer: {
      backgroundColor: t.surfaceSoftBlue,
      borderRadius: 18,
      padding: 12,
      borderWidth: 1,
      borderColor: t.border,
      gap: 8,
    },
    blockHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 2,
      marginBottom: 2,
    },
    blockTitle: {
      fontSize: 13,
      fontWeight: '800',
      color: t.textPrimary,
    },
    blockBadge: {
      backgroundColor: t.accent,
      color: '#ffffff',
      fontSize: 11,
      fontWeight: '800',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      overflow: 'hidden',
    },
    paidCountBadge: {
      backgroundColor: '#16a34a26',
      color: '#22c55e',
      fontSize: 11,
      fontWeight: '800',
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      overflow: 'hidden',
    },
    emptyBox: {
      backgroundColor: t.surface,
      borderRadius: 14,
      padding: 16,
      alignItems: 'center',
    },
    emptyBoxText: {
      fontSize: 12,
      color: t.textMuted,
      textAlign: 'center',
      lineHeight: 18,
    },
    compactCard: {
      backgroundColor: t.surface,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: t.border,
      overflow: 'hidden',
      ...cardShadow,
    },
    compactCardExpanded: {
      borderColor: t.accent,
    },
    compactRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 11,
      paddingVertical: 10,
      gap: 10,
    },
    compactLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
      gap: 9,
    },
    catIndicatorBar: {
      width: 4,
      height: 28,
      borderRadius: 2,
    },
    compactTitleWrap: {
      flex: 1,
    },
    compactTitle: {
      fontSize: 14,
      fontWeight: '700',
      color: t.textPrimary,
    },
    textStrike: {
      textDecorationLine: 'line-through',
      color: t.textMuted,
    },
    compactMeta: {
      fontSize: 11,
      color: t.textMuted,
      fontWeight: '500',
      marginTop: 1,
    },
    compactRight: {
      alignItems: 'flex-end',
      gap: 3,
    },
    compactAmount: {
      fontSize: 14,
      fontWeight: '800',
      color: t.textPrimary,
    },
    textMuted: {
      color: '#22c55e',
    },
    paidChip: {
      fontSize: 10,
      fontWeight: '700',
      color: '#22c55e',
      backgroundColor: '#16a34a1c',
      paddingHorizontal: 7,
      paddingVertical: 1,
      borderRadius: 6,
      overflow: 'hidden',
    },
    daysPill: {
      fontSize: 10,
      fontWeight: '800',
      paddingHorizontal: 7,
      paddingVertical: 1,
      borderRadius: 6,
      overflow: 'hidden',
    },
    daysPillUrgent: {
      backgroundColor: '#ef444424',
      color: '#f87171',
    },
    daysPillSoon: {
      backgroundColor: '#f59e0b24',
      color: '#fbbf24',
    },
    daysPillNormal: {
      backgroundColor: t.pillInactive,
      color: t.textSecondary,
    },
    expandedBody: {
      paddingHorizontal: 12,
      paddingBottom: 11,
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: t.border,
      backgroundColor: t.surfaceAlt,
      gap: 8,
    },
    expandedInfoRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    expandedInfoText: {
      fontSize: 11,
      fontWeight: '600',
      color: t.textSecondary,
    },
    progressTrack: {
      height: 6,
      backgroundColor: t.pillInactive,
      borderRadius: 999,
      overflow: 'hidden',
    },
    progressFill: {
      height: 6,
      backgroundColor: '#16a34a',
      borderRadius: 999,
    },
    partialText: {
      fontSize: 11,
      color: '#22c55e',
      fontWeight: '700',
    },
    noteText: {
      fontSize: 12,
      color: t.textSecondary,
    },
    txActions: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: 6,
      paddingTop: 2,
    },
    miniBtn: {
      paddingHorizontal: 9,
      paddingVertical: 6,
      borderRadius: 8,
      alignItems: 'center',
    },
    miniBtnSuccess: {
      backgroundColor: '#16a34a',
    },
    miniBtnNeutral: {
      backgroundColor: t.surface,
      borderWidth: 1,
      borderColor: t.border,
    },
    miniBtnEdit: {
      backgroundColor: t.accentSoft,
    },
    miniBtnText: {
      fontSize: 11,
      fontWeight: '700',
      color: '#ffffff',
    },
    miniBtnTextDark: {
      color: t.textPrimary,
    },
    miniBtnEditText: {
      fontSize: 11,
      fontWeight: '700',
      color: t.accent,
    },
    deletePad: {
      marginLeft: 'auto',
      paddingHorizontal: 6,
      paddingVertical: 4,
    },
    deleteTxt: {
      fontSize: 11,
      fontWeight: '700',
      color: '#f87171',
    },
    footerTotalsCard: {
      backgroundColor: t.surface,
      borderRadius: 14,
      padding: 13,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: t.border,
      marginTop: 2,
    },
    alignEnd: {
      alignItems: 'flex-end',
    },
    footerTotalTitle: {
      fontSize: 11,
      color: t.textMuted,
      fontWeight: '600',
    },
    footerTotalVal: {
      fontSize: 15,
      fontWeight: '800',
      color: t.textPrimary,
      marginTop: 2,
    },
    footerKalanVal: {
      fontSize: 15,
      fontWeight: '800',
      color: t.accent,
      marginTop: 2,
    },
    paidListSection: {
      backgroundColor: t.surface,
      borderRadius: 18,
      padding: 12,
      borderWidth: 1,
      borderColor: t.border,
      gap: 8,
      ...cardShadow,
    },
    sectionTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: t.textPrimary,
    },
    paidSubtotalRow: {
      backgroundColor: '#16a34a18',
      borderRadius: 12,
      padding: 11,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: 2,
      borderWidth: 1,
      borderColor: t.borderGreen,
    },
    paidSubtotalLabel: {
      fontSize: 13,
      fontWeight: '700',
      color: '#22c55e',
    },
    paidSubtotalVal: {
      fontSize: 14,
      fontWeight: '800',
      color: '#22c55e',
    },
    calendarCard: {
      backgroundColor: t.surface,
      borderRadius: 18,
      padding: 14,
      borderWidth: 1,
      borderColor: t.border,
      gap: 14,
      ...cardShadow,
    },
    weekHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    weekDayText: {
      width: '14.28%',
      textAlign: 'center',
      fontSize: 11,
      fontWeight: '700',
      color: t.textMuted,
    },
    calendarGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
    },
    dayCellEmpty: {
      width: '14.28%',
      height: 44,
    },
    dayCell: {
      width: '14.28%',
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 11,
    },
    dayCellSelected: {
      backgroundColor: t.accent,
    },
    dayNum: {
      fontSize: 13,
      fontWeight: '700',
      color: t.textPrimary,
    },
    dayNumSelected: {
      color: '#ffffff',
    },
    dotsRow: {
      flexDirection: 'row',
      gap: 3,
      marginTop: 3,
      height: 6,
    },
    dot: {
      width: 5,
      height: 5,
      borderRadius: 2.5,
    },
    selectedDayBox: {
      borderTopWidth: 1,
      borderTopColor: t.border,
      paddingTop: 12,
      gap: 8,
    },
    selectedDayTitle: {
      fontSize: 14,
      fontWeight: '800',
      color: t.textPrimary,
    },
    mutedHint: {
      fontSize: 12,
      color: t.textMuted,
    },
    monthSplitSection: {
      borderTopWidth: 1,
      borderTopColor: t.border,
      paddingTop: 12,
      gap: 8,
    },
    splitRowCard: {
      backgroundColor: t.surfaceAlt,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 12,
      paddingHorizontal: 12,
      paddingVertical: 11,
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    splitLeftDotWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    splitDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    splitRowLabel: {
      fontSize: 13,
      fontWeight: '700',
      color: t.textSecondary,
    },
    splitDebtVal: {
      fontSize: 14,
      fontWeight: '800',
      color: '#f87171',
    },
    splitPaidVal: {
      fontSize: 14,
      fontWeight: '800',
      color: '#22c55e',
    },
    splitIncomeVal: {
      fontSize: 14,
      fontWeight: '800',
      color: t.accent,
    },
    analysisWrap: {
      gap: 12,
    },
    balanceCard: {
      backgroundColor: t.surface,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: t.border,
      gap: 12,
      ...cardShadow,
    },
    balanceCardTitle: {
      fontSize: 15,
      fontWeight: '800',
      color: t.textPrimary,
    },
    balanceMetrics: {
      flexDirection: 'row',
      gap: 8,
    },
    metricBox: {
      flex: 1,
      backgroundColor: t.surfaceAlt,
      borderRadius: 12,
      padding: 10,
      borderWidth: 1,
      borderColor: t.border,
    },
    metricLabel: {
      fontSize: 11,
      color: t.textMuted,
      fontWeight: '600',
    },
    metricIncome: {
      fontSize: 14,
      fontWeight: '800',
      color: '#22c55e',
      marginTop: 3,
    },
    metricExpense: {
      fontSize: 14,
      fontWeight: '800',
      color: '#f87171',
      marginTop: 3,
    },
    metricNet: {
      fontSize: 14,
      fontWeight: '800',
      color: t.accent,
      marginTop: 3,
    },
    incomeLinesBox: {
      backgroundColor: t.surfaceAlt,
      borderRadius: 12,
      padding: 11,
      borderWidth: 1,
      borderColor: t.border,
      gap: 6,
    },
    incomeLineRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    incomeLineLabel: {
      fontSize: 12,
      fontWeight: '600',
      color: t.textSecondary,
    },
    incomeLineVal: {
      fontSize: 12,
      fontWeight: '800',
      color: t.textPrimary,
    },
    limitBox: {
      backgroundColor: t.surfaceAlt,
      borderRadius: 12,
      padding: 11,
      borderWidth: 1,
      borderColor: t.border,
      gap: 6,
    },
    limitHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    limitTitle: {
      fontSize: 12,
      fontWeight: '700',
      color: t.textSecondary,
    },
    limitPct: {
      fontSize: 12,
      fontWeight: '800',
      color: t.accent,
    },
    incomeBtn: {
      backgroundColor: t.accentSoft,
      paddingVertical: 10,
      borderRadius: 11,
      alignItems: 'center',
    },
    incomeBtnText: {
      color: t.accent,
      fontSize: 12,
      fontWeight: '700',
    },
    mapCard: {
      backgroundColor: t.surface,
      borderRadius: 18,
      padding: 16,
      borderWidth: 1,
      borderColor: t.border,
      gap: 12,
      ...cardShadow,
    },
    stackedBar: {
      flexDirection: 'row',
      borderRadius: 999,
      overflow: 'hidden',
      backgroundColor: t.pillInactive,
    },
    mapRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 4,
    },
    mapLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    catDot: {
      width: 10,
      height: 10,
      borderRadius: 5,
    },
    mapCatName: {
      fontSize: 13,
      fontWeight: '600',
      color: t.textSecondary,
    },
    mapRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    mapPct: {
      fontSize: 12,
      fontWeight: '700',
      color: t.textMuted,
    },
    mapAmt: {
      fontSize: 13,
      fontWeight: '800',
      color: t.textPrimary,
    },
    bottomNav: {
      flexDirection: 'row',
      backgroundColor: t.surface,
      borderTopWidth: 1,
      borderTopColor: t.border,
      paddingVertical: 8,
      paddingHorizontal: 12,
      gap: 8,
    },
    navItem: {
      flex: 1,
      paddingVertical: 9,
      borderRadius: 12,
      alignItems: 'center',
    },
    navItemActive: {
      backgroundColor: t.accentSoft,
    },
    navText: {
      fontSize: 12,
      fontWeight: '700',
      color: t.textMuted,
    },
    navTextActive: {
      color: t.accent,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: t.modalBackdrop,
      justifyContent: 'center',
      padding: 18,
    },
    modalCard: {
      backgroundColor: t.surface,
      borderRadius: 20,
      padding: 20,
      borderWidth: 1,
      borderColor: t.border,
      gap: 10,
    },
    modalTitle: {
      fontSize: 18,
      fontWeight: '800',
      color: t.textPrimary,
    },
    modalSub: {
      fontSize: 13,
      color: t.textSecondary,
      lineHeight: 19,
    },
    modalLabel: {
      fontSize: 12,
      fontWeight: '700',
      color: t.textSecondary,
    },
    historyScroll: {
      maxHeight: 130,
      backgroundColor: t.surfaceAlt,
      borderRadius: 11,
      padding: 10,
      borderWidth: 1,
      borderColor: t.border,
    },
    historyItem: {
      fontSize: 12,
      color: t.textSecondary,
      marginBottom: 4,
    },
    input: {
      backgroundColor: t.surfaceAlt,
      borderWidth: 1,
      borderColor: t.border,
      borderRadius: 11,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 14,
      color: t.textPrimary,
    },
    rowGap: {
      flexDirection: 'row',
      gap: 10,
    },
    flex1: {
      flex: 1,
    },
    chipWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 7,
    },
    tplChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: t.pillInactive,
      borderWidth: 1,
      borderColor: t.border,
    },
    tplChipText: {
      fontSize: 11,
      fontWeight: '700',
      color: t.textSecondary,
    },
    chip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: t.pillInactive,
    },
    chipActive: {
      backgroundColor: t.accent,
    },
    chipText: {
      fontSize: 12,
      fontWeight: '600',
      color: t.textSecondary,
    },
    chipTextActive: {
      color: '#ffffff',
    },
    addCatChip: {
      paddingHorizontal: 11,
      paddingVertical: 6,
      borderRadius: 999,
      backgroundColor: t.accentSoft,
      borderWidth: 1,
      borderColor: t.accent,
    },
    addCatChipText: {
      fontSize: 12,
      fontWeight: '700',
      color: t.accent,
    },
    colorRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 10,
      paddingVertical: 4,
    },
    colorCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
    },
    colorCircleSelected: {
      borderWidth: 3,
      borderColor: t.textPrimary,
    },
    primaryBtn: {
      backgroundColor: t.accent,
      paddingVertical: 12,
      borderRadius: 11,
      alignItems: 'center',
      marginTop: 4,
    },
    successBtn: {
      backgroundColor: '#16a34a',
      paddingVertical: 12,
      borderRadius: 11,
      alignItems: 'center',
      marginTop: 4,
    },
    darkBtn: {
      backgroundColor: t.isDark ? '#334155' : '#0f172a',
      paddingVertical: 12,
      borderRadius: 11,
      alignItems: 'center',
    },
    dangerBtn: {
      backgroundColor: '#dc2626',
      paddingVertical: 12,
      borderRadius: 11,
      alignItems: 'center',
    },
    primaryBtnText: {
      color: '#ffffff',
      fontSize: 13,
      fontWeight: '700',
    },
    cancelBtn: {
      paddingVertical: 8,
      alignItems: 'center',
    },
    cancelBtnText: {
      color: t.textMuted,
      fontSize: 13,
      fontWeight: '600',
    },
  });
}
