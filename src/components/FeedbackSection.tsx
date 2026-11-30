import React, { useEffect, useState } from 'react';
import {
  Film,
  Lightbulb,
  Bug,
  Star,
  Send,
  Trash2,
  MessageSquare,
  CheckCircle2,
  Clock,
  Sparkles,
  Reply,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { useFeedback } from '@/context/FeedbackContext';
import {
  submitFeedback,
  getUserFeedback,
  deleteFeedbackItem,
  FeedbackCategory,
  FeedbackItem,
  FeedbackStatus,
} from '@/services/firebaseService';

const CATEGORY_OPTIONS: {
  id: FeedbackCategory;
  icon: React.ComponentType<{ className?: string }>;
  labelAr: string;
  labelEn: string;
  placeholderAr: string;
  placeholderEn: string;
}[] = [
  {
    id: 'missing_content',
    icon: Film,
    labelAr: 'طلب فيلم أو مسلسل ناقص',
    labelEn: 'Missing Movie / Series',
    placeholderAr: 'مثال: إضافة فيلم Inception أو مسلسل Breaking Bad...',
    placeholderEn: 'e.g., Please add Inception or Breaking Bad...',
  },
  {
    id: 'feature_request',
    icon: Lightbulb,
    labelAr: 'اقتراح ميزة أو تطوير',
    labelEn: 'Feature Suggestion',
    placeholderAr: 'مثال: إضافة فلتر حسب سنة الإصدار أو التقييم...',
    placeholderEn: 'e.g., Add a release year or rating filter...',
  },
  {
    id: 'bug_report',
    icon: Bug,
    labelAr: 'إبلاغ عن مشكلة أو سيرفر',
    labelEn: 'Bug / Broken Server',
    placeholderAr: 'مثال: السيرفر الأول لا يعمل في فيلم ...',
    placeholderEn: 'e.g., Server 1 fails to load on movie ...',
  },
  {
    id: 'general_review',
    icon: Star,
    labelAr: 'تقييم ورأي عام',
    labelEn: 'General Review',
    placeholderAr: 'شاركنا انطباعك العام عن الموقع...',
    placeholderEn: 'Share your overall experience with LionStream...',
  },
];

export const getStatusLabel = (status: FeedbackStatus, isAr: boolean) => {
  switch (status) {
    case 'new':
      return {
        text: isAr ? 'جديد' : 'New',
        colorClass: 'text-amber-500',
        Icon: Clock,
      };
    case 'reviewed':
      return {
        text: isAr ? 'قيد المراجعة' : 'Under Review',
        colorClass: 'text-sky-400',
        Icon: MessageSquare,
      };
    case 'planned':
      return {
        text: isAr ? 'مخطط للتنفيذ' : 'Planned',
        colorClass: 'text-violet-400',
        Icon: Sparkles,
      };
    case 'resolved':
      return {
        text: isAr ? 'تم التنفيذ' : 'Resolved',
        colorClass: 'text-emerald-500',
        Icon: CheckCircle2,
      };
  }
};

export const getCategoryLabel = (category: FeedbackCategory, isAr: boolean) => {
  const found = CATEGORY_OPTIONS.find((c) => c.id === category);
  if (!found) return isAr ? 'تقييم ورأي عام' : 'General Review';
  return isAr ? found.labelAr : found.labelEn;
};

export default function FeedbackSection() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const { showFeedback } = useFeedback();
  const isAr = language === 'ar';

  const [category, setCategory] = useState<FeedbackCategory>('missing_content');
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [mySubmissions, setMySubmissions] = useState<FeedbackItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadHistory = async () => {
    if (!user) return;
    setLoadingHistory(true);
    try {
      const items = await getUserFeedback(user.uid);
      setMySubmissions(items);
    } catch (err) {
      console.error('Failed to load user feedback:', err);
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [user?.uid]);

  const activeCategory =
    CATEGORY_OPTIONS.find((c) => c.id === category) || CATEGORY_OPTIONS[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();

    if (trimmedSubject.length < 2) {
      showFeedback(
        isAr
          ? 'يرجى كتابة عنوان مختصر لا يقل عن حرفين.'
          : 'Please enter a short subject (at least 2 characters).',
        'warning'
      );
      return;
    }

    if (trimmedMessage.length < 5) {
      showFeedback(
        isAr
          ? 'يرجى كتابة تفاصيل كافية (5 أحرف على الأقل).'
          : 'Please enter enough details (at least 5 characters).',
        'warning'
      );
      return;
    }

    setSubmitting(true);
    try {
      await submitFeedback({
        category,
        rating,
        subject: trimmedSubject,
        message: trimmedMessage,
      });

      setSubject('');
      setMessage('');
      setRating(5);

      showFeedback(
        isAr
          ? 'شكراً لمشاركتك! تم إرسال رأيك بنجاح إلى إدارة الموقع.'
          : 'Thank you! Your feedback has been sent to the site admin.',
        'success'
      );
      await loadHistory();
    } catch (err: any) {
      console.error(err);
      showFeedback(
        isAr
          ? 'تعذر إرسال مشاركتك حالياً. يرجى المحاولة مرة أخرى.'
          : 'Could not submit your feedback right now. Please try again.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteFeedbackItem(id);
      setMySubmissions((prev) => prev.filter((item) => item.id !== id));
      showFeedback(
        isAr ? 'تم حذف المشاركة بنجاح.' : 'Submission deleted.',
        'info'
      );
    } catch {
      showFeedback(
        isAr ? 'فشل حذف المشاركة.' : 'Failed to delete submission.',
        'error'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const ratingLabelsAr = ['', 'ضعيف', 'مقبول', 'جيد', 'جيد جداً', 'ممتاز'];
  const ratingLabelsEn = ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent'];
  const displayedRating = hoverRating || rating;

  return (
    <div dir={isAr ? 'rtl' : 'ltr'} className="space-y-10">
      {/* Header */}
      <div className="border-b border-[var(--border-color)] pb-5">
        <h2 className="text-2xl font-bold tracking-tight">
          {isAr ? 'رأيك يهمنا' : 'Your Opinion Matters'}
        </h2>
        <p className="mt-1.5 text-sm text-gray-400 leading-relaxed">
          {isAr
            ? 'اطلب فيلماً أو مسلسلاً ناقصاً، اقترح ميزة جديدة، أو أبلغ عن أي مشكلة — تصل رسالتك مباشرة إلى إدارة الموقع.'
            : 'Request a missing movie or series, suggest a new feature, or report an issue — your message goes straight to the site owner.'}
        </p>
      </div>

      {/* Form */}
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Category selector */}
        <div className="space-y-2.5">
          <label className="block text-xs font-semibold text-gray-400">
            {isAr ? 'نوع المشاركة' : 'Feedback Type'}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {CATEGORY_OPTIONS.map((option) => {
              const Icon = option.icon;
              const isSelected = category === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setCategory(option.id)}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm font-semibold transition-all text-start ${
                    isSelected
                      ? 'border-[#E50914] bg-[#E50914]/10 text-[var(--text-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-primary)] text-gray-400 hover:border-gray-500 hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      isSelected ? 'text-[#E50914]' : 'text-gray-400'
                    }`}
                  />
                  <span className="truncate">
                    {isAr ? option.labelAr : option.labelEn}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Star Rating */}
        <div className="space-y-2.5">
          <label className="block text-xs font-semibold text-gray-400">
            {isAr ? 'تقييمك لتجربة الموقع' : 'Rate Your Experience'}
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1" role="radiogroup" aria-label={isAr ? 'التقييم' : 'Rating'}>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  aria-label={`${star} / 5`}
                  className="p-1.5 rounded-lg transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E50914]"
                >
                  <Star
                    className={`h-6 w-6 transition-colors ${
                      star <= displayedRating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-gray-600'
                    }`}
                  />
                </button>
              ))}
            </div>
            <span className="text-sm font-medium text-gray-300 tabular-nums">
              {displayedRating}/5 ·{' '}
              {isAr ? ratingLabelsAr[displayedRating] : ratingLabelsEn[displayedRating]}
            </span>
          </div>
        </div>

        {/* Subject */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <label htmlFor="feedback-subject" className="font-semibold">
              {isAr ? 'العنوان المختصر' : 'Short Title'}
            </label>
            <span className="font-mono tabular-nums">{subject.length}/120</span>
          </div>
          <input
            id="feedback-subject"
            type="text"
            maxLength={120}
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder={isAr ? activeCategory.placeholderAr : activeCategory.placeholderEn}
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] px-4 py-3 text-sm outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/20 transition-all"
          />
        </div>

        {/* Message */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-gray-400">
            <label htmlFor="feedback-message" className="font-semibold">
              {isAr ? 'تفاصيل رأيك أو طلبك' : 'Details'}
            </label>
            <span className="font-mono tabular-nums">{message.length}/1500</span>
          </div>
          <textarea
            id="feedback-message"
            rows={4}
            maxLength={1500}
            required
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={
              isAr
                ? 'اكتب كل التفاصيل التي تريد إضافتها أو تحسينها في الموقع...'
                : 'Write any details, missing titles, or suggestions you would like us to know...'
            }
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-primary)] px-4 py-3 text-sm leading-relaxed outline-none focus:border-[#E50914] focus:ring-2 focus:ring-[#E50914]/20 transition-all resize-y"
          />
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-xs text-gray-500">
            {isAr
              ? `سيتم الإرسال باسم: ${user?.displayName || user?.email}`
              : `Submitting as: ${user?.displayName || user?.email}`}
          </span>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-[#E50914] px-6 py-3 text-sm font-bold text-white transition-all hover:bg-[#c80812] active:scale-[0.98] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {submitting ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            <span>{isAr ? 'إرسال الرأي' : 'Send Feedback'}</span>
          </button>
        </div>
      </form>

      {/* Previous submissions */}
      <div className="border-t border-[var(--border-color)] pt-8 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold">
            {isAr ? 'مشاركاتي السابقة' : 'My Previous Submissions'}
          </h3>
          <span className="text-xs text-gray-400 font-mono tabular-nums">
            {mySubmissions.length}
          </span>
        </div>

        {loadingHistory ? (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-20 rounded-xl bg-white/5 animate-pulse border border-[var(--border-color)]"
              />
            ))}
          </div>
        ) : mySubmissions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--border-color)] py-10 px-6 text-center text-sm text-gray-500">
            {isAr
              ? 'لم تقم بإرسال أي اقتراحات أو آراء بعد. شاركنا أول رأي لك من النموذج أعلاه.'
              : 'You have not submitted any feedback yet. Share your first suggestion above.'}
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-color)] border-t border-b border-[var(--border-color)]">
            {mySubmissions.map((item) => {
              const statusMeta = getStatusLabel(item.status, isAr);
              const StatusIcon = statusMeta.Icon;
              return (
                <div key={item.id} className="py-5 space-y-2.5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <h4 className="font-bold text-base truncate">{item.subject}</h4>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-400">
                        <span>{getCategoryLabel(item.category, isAr)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {item.rating}/5 ★
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {item.createdAt.toLocaleDateString(isAr ? 'ar-EG' : 'en-US')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className={`inline-flex items-center gap-1 font-semibold ${statusMeta.colorClass}`}>
                          <StatusIcon className="h-3.5 w-3.5" />
                          {statusMeta.text}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => handleDelete(item.id)}
                      className="p-2 text-gray-500 hover:text-red-500 transition-colors rounded-lg shrink-0"
                      title={isAr ? 'حذف' : 'Delete'}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>

                  <p className="text-sm text-gray-300 leading-relaxed whitespace-pre-wrap break-words">
                    {item.message}
                  </p>

                  {item.adminReply && (
                    <div className="mt-3 rounded-xl bg-white/5 border border-[var(--border-color)] px-4 py-3 space-y-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#E50914]">
                        <Reply className="h-3.5 w-3.5" />
                        <span>{isAr ? 'رد إدارة الموقع' : 'Admin Reply'}</span>
                      </div>
                      <p className="text-sm text-gray-200 leading-relaxed whitespace-pre-wrap break-words">
                        {item.adminReply}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
