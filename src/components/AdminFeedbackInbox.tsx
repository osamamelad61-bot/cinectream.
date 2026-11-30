import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  RefreshCw,
  Trash2,
  Send,
  Star,
  Inbox,
  Check,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useFeedback } from '@/context/FeedbackContext';
import {
  getAllFeedback,
  updateFeedbackAdmin,
  deleteFeedbackItem,
  FeedbackCategory,
  FeedbackItem,
  FeedbackStatus,
} from '@/services/firebaseService';
import { getSafeImageUrl } from '@/utils/security';
import { getCategoryLabel, getStatusLabel } from './FeedbackSection';

export default function AdminFeedbackInbox() {
  const { language } = useLanguage();
  const { showFeedback } = useFeedback();
  const isAr = language === 'ar';

  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FeedbackCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FeedbackStatus>('all');

  const [draftReplies, setDraftReplies] = useState<Record<string, string>>({});
  const [draftStatuses, setDraftStatuses] = useState<Record<string, FeedbackStatus>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getAllFeedback();
      setItems(data);
      const replies: Record<string, string> = {};
      const statuses: Record<string, FeedbackStatus> = {};
      data.forEach((item) => {
        replies[item.id] = item.adminReply || '';
        statuses[item.id] = item.status;
      });
      setDraftReplies(replies);
      setDraftStatuses(statuses);
    } catch (err: any) {
      console.error('Failed to load admin feedback inbox:', err);
      setError(
        isAr
          ? 'تعذر تحميل آراء المستخدمين. تأكد من تسجيل الدخول بحساب الإدارة الموثق.'
          : 'Could not load feedback inbox. Make sure you are signed in with the verified admin account.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const stats = useMemo(() => {
    const total = items.length;
    const unread = items.filter((i) => i.status === 'new').length;
    const missingRequests = items.filter((i) => i.category === 'missing_content').length;
    const avgRating =
      total > 0
        ? (items.reduce((acc, i) => acc + i.rating, 0) / total).toFixed(1)
        : '0.0';
    return { total, unread, missingRequests, avgRating };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (q) {
        const haystack = `${item.subject} ${item.message} ${item.userName} ${item.userEmail}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [items, searchQuery, categoryFilter, statusFilter]);

  const handleSaveUpdate = async (id: string) => {
    setSavingId(id);
    try {
      const nextStatus = draftStatuses[id] || 'reviewed';
      const nextReply = (draftReplies[id] || '').trim();
      await updateFeedbackAdmin(id, {
        status: nextStatus,
        adminReply: nextReply,
      });
      setItems((prev) =>
        prev.map((item) =>
          item.id === id
            ? { ...item, status: nextStatus, adminReply: nextReply, updatedAt: new Date() }
            : item
        )
      );
      showFeedback(
        isAr ? 'تم حفظ التحديث والرد بنجاح.' : 'Status and reply saved.',
        'success'
      );
    } catch {
      showFeedback(
        isAr ? 'فشل حفظ التحديث.' : 'Failed to save update.',
        'error'
      );
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setSavingId(id);
    try {
      await deleteFeedbackItem(id);
      setItems((prev) => prev.filter((item) => item.id !== id));
      setConfirmDeleteId(null);
      showFeedback(
        isAr ? 'تم حذف الرسالة.' : 'Feedback deleted.',
        'info'
      );
    } catch {
      showFeedback(
        isAr ? 'فشل حذف الرسالة.' : 'Failed to delete feedback.',
        'error'
      );
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-color)] pb-5">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">
            {isAr ? 'صندوق آراء المستخدمين (الإدارة)' : 'User Feedback Inbox (Admin)'}
          </h2>
          <p className="mt-1 text-sm text-gray-400">
            {isAr
              ? 'جميع الطلبات والاقتراحات والبلاغات وتقييمات الزوار المرتبطة بحسابك الرئيسي.'
              : 'All user requests, suggestions, bug reports, and reviews sent to your admin account.'}
          </p>
        </div>

        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] px-4 py-2 text-xs font-semibold hover:border-[#E50914] transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{isAr ? 'تحديث' : 'Refresh'}</span>
        </button>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-b border-[var(--border-color)] pb-6">
        <div className="space-y-1">
          <div className="text-xs text-gray-400">
            {isAr ? 'إجمالي المشاركات' : 'Total Feedback'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums">{stats.total}</div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-gray-400">
            {isAr ? 'رسائل جديدة' : 'New Messages'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-amber-500">
            {stats.unread}
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-gray-400">
            {isAr ? 'متوسط التقييم' : 'Average Rating'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums flex items-center gap-1.5">
            <span>{stats.avgRating}</span>
            <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
          </div>
        </div>
        <div className="space-y-1">
          <div className="text-xs text-gray-400">
            {isAr ? 'طلبات أفلام ومسلسلات' : 'Content Requests'}
          </div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#E50914]">
            {stats.missingRequests}
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 -translate-y-1/2 start-3.5 h-4 w-4 text-gray-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isAr
                ? 'ابحث في العنوان، الرسالة، اسم المستخدم أو الإيميل...'
                : 'Search subject, message, user name, or email...'
            }
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] ps-10 pe-4 py-2.5 text-sm outline-none focus:border-[#E50914] transition-colors"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', ar: 'كل الأنواع', en: 'All Types' },
              { id: 'missing_content', ar: 'طلب محتوى', en: 'Missing Content' },
              { id: 'feature_request', ar: 'اقتراح ميزة', en: 'Feature' },
              { id: 'bug_report', ar: 'بلاغ مشكلة', en: 'Bug Report' },
              { id: 'general_review', ar: 'تقييم عام', en: 'Review' },
            ] as const
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat.id
                  ? 'bg-[#E50914] text-white'
                  : 'bg-[var(--bg-primary)] text-gray-400 border border-[var(--border-color)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isAr ? cat.ar : cat.en}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', ar: 'كل الحالات', en: 'All Statuses' },
              { id: 'new', ar: 'جديد', en: 'New' },
              { id: 'reviewed', ar: 'قيد المراجعة', en: 'Reviewed' },
              { id: 'planned', ar: 'مخطط للتنفيذ', en: 'Planned' },
              { id: 'resolved', ar: 'تم التنفيذ', en: 'Resolved' },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st.id
                  ? 'bg-white text-black font-bold'
                  : 'bg-[var(--bg-primary)] text-gray-400 border border-[var(--border-color)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isAr ? st.ar : st.en}
            </button>
          ))}
        </div>
      </div>

      {/* Content states */}
      {error ? (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-5 text-sm text-red-400">
          {error}
        </div>
      ) : loading ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-32 rounded-xl bg-white/5 animate-pulse border border-[var(--border-color)]"
            />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-color)] py-14 px-6 text-center space-y-2">
          <Inbox className="mx-auto h-10 w-10 text-gray-500" />
          <p className="text-sm font-semibold text-gray-300">
            {isAr ? 'لا توجد رسائل مطابقة للبحث حالياً' : 'No matching feedback messages'}
          </p>
          <p className="text-xs text-gray-500">
            {isAr
              ? 'ستظهر هنا أي آراء أو طلبات يرسلها المستخدمون فور وصولها.'
              : 'User submissions will appear here immediately as they arrive.'}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-color)] border-t border-b border-[var(--border-color)]">
          {filteredItems.map((item) => {
            const statusMeta = getStatusLabel(item.status, isAr);
            const StatusIcon = statusMeta.Icon;
            const avatarSrc = getSafeImageUrl(
              item.userPhoto,
              `https://ui-avatars.com/api/?name=${encodeURIComponent(item.userName || 'U')}&background=E50914&color=fff`
            );

            return (
              <div key={item.id} className="py-6 space-y-4">
                {/* Top Metadata Line */}
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <img
                      src={avatarSrc}
                      alt={item.userName}
                      referrerPolicy="no-referrer"
                      className="h-10 w-10 rounded-full object-cover border border-[var(--border-color)] shrink-0"
                    />
                    <div className="min-w-0 space-y-1">
                      <h4 className="font-bold text-base break-words">{item.subject}</h4>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-400">
                        <span className="font-medium text-gray-200">{item.userName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{item.userEmail}</span>
                        <span aria-hidden="true">·</span>
                        <span>{getCategoryLabel(item.category, isAr)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums text-amber-400">
                          {item.rating}/5 ★
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {item.createdAt.toLocaleString(isAr ? 'ar-EG' : 'en-US', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusMeta.colorClass}`}>
                    <StatusIcon className="h-3.5 w-3.5" />
                    <span>{statusMeta.text}</span>
                  </div>
                </div>

                {/* Message Body */}
                <p className="text-sm text-gray-200 leading-relaxed whitespace-pre-wrap break-words ps-13">
                  {item.message}
                </p>

                {/* Admin Action Controls */}
                <div className="pt-2 flex flex-col gap-3">
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                    <select
                      aria-label={isAr ? 'تحديث الحالة' : 'Update Status'}
                      value={draftStatuses[item.id] || item.status}
                      onChange={(e) =>
                        setDraftStatuses((prev) => ({
                          ...prev,
                          [item.id]: e.target.value as FeedbackStatus,
                        }))
                      }
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] px-3 py-2.5 text-xs font-semibold outline-none focus:border-[#E50914]"
                    >
                      <option value="new">{isAr ? 'جديد' : 'New'}</option>
                      <option value="reviewed">{isAr ? 'قيد المراجعة' : 'Under Review'}</option>
                      <option value="planned">{isAr ? 'مخطط للتنفيذ' : 'Planned'}</option>
                      <option value="resolved">{isAr ? 'تم التنفيذ' : 'Resolved'}</option>
                    </select>

                    <input
                      type="text"
                      maxLength={1000}
                      value={draftReplies[item.id] ?? ''}
                      onChange={(e) =>
                        setDraftReplies((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder={
                        isAr
                          ? 'اكتب رداً يظهر للمستخدم (اختياري)...'
                          : 'Write a reply visible to the user (optional)...'
                      }
                      className="md:col-span-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs outline-none focus:border-[#E50914]"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    {confirmDeleteId === item.id ? (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-red-400 font-semibold">
                          {isAr ? 'تأكيد الحذف؟' : 'Confirm delete?'}
                        </span>
                        <button
                          type="button"
                          disabled={savingId === item.id}
                          onClick={() => handleDelete(item.id)}
                          className="rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-700"
                        >
                          {isAr ? 'نعم' : 'Yes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-gray-400 hover:text-white"
                        >
                          {isAr ? 'إلغاء' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-red-500 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{isAr ? 'حذف' : 'Delete'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={savingId === item.id}
                      onClick={() => handleSaveUpdate(item.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#E50914] px-4 py-2 text-xs font-bold text-white hover:bg-[#c80812] transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {savingId === item.id ? (
                        <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                      ) : draftReplies[item.id]?.trim() ? (
                        <Send className="h-3.5 w-3.5" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>{isAr ? 'حفظ التحديث' : 'Save Update'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
