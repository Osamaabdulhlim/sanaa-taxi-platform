import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Headphones,
  Loader2,
  MessageSquarePlus,
  Phone,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { getDataMode } from '../../services';
import { useDriverStore } from '../../store';
import type {
  SupportTicketCategory,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../types';

const DEMO_CONTACTS = [
  {
    id: 'ops',
    title: 'عمليات السائقين (Demo)',
    phone: '770000101',
    icon: Headphones,
  },
  {
    id: 'safety',
    title: 'الطوارئ والأمان (Demo)',
    phone: '770000911',
    icon: ShieldAlert,
  },
];

const CATEGORY_OPTIONS: Array<{ value: SupportTicketCategory; label: string }> = [
  { value: 'payment', label: 'دفع ومحفظة' },
  { value: 'trip_issue', label: 'مشكلة رحلة' },
  { value: 'account', label: 'حساب ومركبة' },
  { value: 'safety', label: 'أمان وسلامة' },
  { value: 'other', label: 'أخرى' },
];

const PRIORITY_OPTIONS: Array<{ value: SupportTicketPriority; label: string }> = [
  { value: 'low', label: 'منخفضة' },
  { value: 'normal', label: 'عادية' },
  { value: 'high', label: 'عالية' },
  { value: 'urgent', label: 'عاجلة' },
];

const STATUS_META: Record<
  SupportTicketStatus,
  { label: string; badgeClass: string }
> = {
  open: {
    label: 'مفتوحة',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  in_progress: {
    label: 'قيد المعالجة',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  resolved: {
    label: 'محلولة',
    badgeClass: 'bg-green-50 text-action-green border-green-200',
  },
  closed: {
    label: 'مغلقة',
    badgeClass: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

function getCategoryLabel(category: SupportTicketCategory): string {
  return CATEGORY_OPTIONS.find((c) => c.value === category)?.label ?? category;
}

function getPriorityLabel(priority: SupportTicketPriority): string {
  return PRIORITY_OPTIONS.find((p) => p.value === priority)?.label ?? priority;
}

function formatDateTime(
  isoDate: string,
  useEasternArabicDigits: boolean,
): string {
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return '—';
  const locale = useEasternArabicDigits ? 'ar-YE' : 'ar-YE-u-nu-latn';
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

export function SupportPage() {
  const trips = useDriverStore((s) => s.trips);
  const supportTickets = useDriverStore((s) => s.supportTickets);
  const isSubmittingTicket = useDriverStore((s) => s.isSubmittingTicket);
  const useEasternArabicDigits = useDriverStore((s) => s.useEasternArabicDigits);
  const storeError = useDriverStore((s) => s.error);
  const clearError = useDriverStore((s) => s.clearError);
  const createSupportTicket = useDriverStore((s) => s.createSupportTicket);

  const isMockMode = getDataMode() === 'mock';

  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicketCategory>('trip_issue');
  const [priority, setPriority] = useState<SupportTicketPriority>('normal');
  const [tripId, setTripId] = useState('');
  const [message, setMessage] = useState('');

  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const linkableTrips = trips.filter((t) => t.status !== 'PENDING');

  const handleCopy = async (id: string, phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
    } catch {
      // تجاهل فشل الحافظة في البيئات المقيدة
    }
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 2000);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmittingTicket) return;

    setFormError(null);
    setSuccessMsg(null);
    clearError();

    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();

    if (trimmedSubject.length < 3) {
      setFormError('يرجى كتابة موضوع واضح لا يقل عن 3 أحرف.');
      return;
    }

    if (trimmedMessage.length < 5) {
      setFormError('يرجى كتابة تفاصيل المشكلة (5 أحرف على الأقل).');
      return;
    }

    const created = await createSupportTicket({
      subject: trimmedSubject,
      category,
      priority,
      tripId: tripId || null,
      message: trimmedMessage,
    });

    if (created) {
      setSubject('');
      setMessage('');
      setTripId('');
      setCategory('trip_issue');
      setPriority('normal');
      setSuccessMsg('تم إرسال تذكرة الدعم الفني بنجاح وسيتم الرد عليك قريباً.');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-extrabold text-navy-dark">الدعم الفني</h2>
        <p className="text-xs text-slate-500">
          تواصل سريع مع فريق التشغيل أو افتح تذكرة دعم جديدة
        </p>
      </div>

      {/* أزرار التواصل السريع (تجريبية) */}
      <section aria-label="التواصل السريع" className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-extrabold text-navy-dark">
            أرقام التواصل السريع
          </h3>
          {isMockMode && (
            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
              أرقام تجريبية · Demo
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {DEMO_CONTACTS.map((item) => {
            const Icon = item.icon;
            const isCopied = copiedId === item.id;
            return (
              <div
                key={item.id}
                className="flex items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      item.id === 'safety'
                        ? 'bg-red-50 text-danger-red'
                        : 'bg-green-50 text-action-green'
                    }`}
                  >
                    <Icon size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-navy-dark">
                      {item.title}
                    </p>
                    <p
                      dir="ltr"
                      className="text-right text-[11px] font-semibold text-slate-500 tabular-nums"
                    >
                      {item.phone}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <a
                    href={`tel:${item.phone}`}
                    aria-label={`اتصال بـ ${item.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl bg-action-green text-white active:scale-95"
                  >
                    <Phone size={15} />
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopy(item.id, item.phone)}
                    aria-label={`نسخ رقم ${item.title}`}
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-soft-surface text-navy-dark hover:bg-slate-200 active:scale-95"
                  >
                    {isCopied ? (
                      <CheckCircle2 size={15} className="text-action-green" />
                    ) : (
                      <Copy size={15} />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* نموذج تذكرة جديدة */}
      <section
        aria-labelledby="new-ticket-heading"
        className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3.5"
      >
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-navy-dark text-taxi-yellow">
            <MessageSquarePlus size={16} />
          </div>
          <h3
            id="new-ticket-heading"
            className="text-sm font-extrabold text-navy-dark"
          >
            إنشاء تذكرة دعم جديدة
          </h3>
        </div>

        {(formError || storeError) && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-danger-red"
          >
            <AlertTriangle size={15} className="mt-0.5 shrink-0" />
            <span className="leading-relaxed">{formError ?? storeError}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 px-3 py-2.5 text-xs font-semibold text-action-green"
          >
            <CheckCircle2 size={15} className="mt-0.5 shrink-0" />
            <span className="leading-relaxed">{successMsg}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <div>
            <label
              htmlFor="ticket-subject"
              className="block text-xs font-bold text-navy-dark mb-1"
            >
              الموضوع
            </label>
            <input
              id="ticket-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="مثال: استفسار عن عمولة رحلة سابقة"
              maxLength={120}
              className="w-full rounded-xl border border-slate-200 bg-soft-surface/60 px-3 py-2.5 text-sm text-navy-dark placeholder:text-slate-400 focus:border-navy-dark focus:bg-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="ticket-category"
                className="block text-xs font-bold text-navy-dark mb-1"
              >
                التصنيف
              </label>
              <select
                id="ticket-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as SupportTicketCategory)
                }
                className="w-full rounded-xl border border-slate-200 bg-soft-surface/60 px-2.5 py-2.5 text-xs font-semibold text-navy-dark focus:border-navy-dark focus:bg-white focus:outline-none"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="ticket-priority"
                className="block text-xs font-bold text-navy-dark mb-1"
              >
                الأولوية
              </label>
              <select
                id="ticket-priority"
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as SupportTicketPriority)
                }
                className="w-full rounded-xl border border-slate-200 bg-soft-surface/60 px-2.5 py-2.5 text-xs font-semibold text-navy-dark focus:border-navy-dark focus:bg-white focus:outline-none"
              >
                {PRIORITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="ticket-trip"
              className="block text-xs font-bold text-navy-dark mb-1"
            >
              رحلة مرتبطة <span className="font-medium text-slate-400">(اختياري)</span>
            </label>
            <select
              id="ticket-trip"
              value={tripId}
              onChange={(e) => setTripId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-soft-surface/60 px-2.5 py-2.5 text-xs font-semibold text-navy-dark focus:border-navy-dark focus:bg-white focus:outline-none"
            >
              <option value="">بدون ربط برحلة محددة</option>
              {linkableTrips.map((trip) => (
                <option key={trip.id} value={trip.id}>
                  {trip.pickup.address} ← {trip.dropoff.address}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="ticket-message"
              className="block text-xs font-bold text-navy-dark mb-1"
            >
              نص الرسالة
            </label>
            <textarea
              id="ticket-message"
              rows={3}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="اشرح المشكلة أو الاستفسار بإيجاز ووضوح..."
              maxLength={1000}
              className="w-full resize-none rounded-xl border border-slate-200 bg-soft-surface/60 px-3 py-2.5 text-sm text-navy-dark placeholder:text-slate-400 focus:border-navy-dark focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmittingTicket}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-taxi-yellow px-4 py-2.5 text-sm font-extrabold text-navy-dark shadow-xs transition-transform active:scale-[0.98] disabled:opacity-60"
          >
            {isSubmittingTicket ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>جارٍ الإرسال...</span>
              </>
            ) : (
              <>
                <Send size={16} />
                <span>إرسال التذكرة</span>
              </>
            )}
          </button>
        </form>
      </section>

      {/* تذاكر الدعم السابقة */}
      <section aria-label="تذاكر الدعم السابقة" className="space-y-2.5">
        <h3 className="text-sm font-extrabold text-navy-dark">
          تذاكر الدعم السابقة ({supportTickets.length})
        </h3>

        {supportTickets.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-8 text-center">
            <p className="text-xs font-medium text-slate-500">
              لم تقم بإنشاء أي تذاكر دعم حتى الآن.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {supportTickets.map((ticket) => {
              const statusMeta = STATUS_META[ticket.status];
              return (
                <article
                  key={ticket.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-navy-dark leading-relaxed">
                      {ticket.subject}
                    </h4>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusMeta.badgeClass}`}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-slate-600">
                    {ticket.message}
                  </p>

                  {ticket.resolutionNote && (
                    <div className="rounded-xl bg-green-50 border border-green-100 px-3 py-2 text-[11px] leading-relaxed text-slate-700">
                      <span className="font-bold text-action-green">رد الدعم: </span>
                      {ticket.resolutionNote}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[10px] font-medium text-slate-500">
                    <span>
                      {getCategoryLabel(ticket.category)} · أولوية{' '}
                      {getPriorityLabel(ticket.priority)}
                    </span>
                    <span className="tabular-nums">
                      {formatDateTime(ticket.createdAt, useEasternArabicDigits)}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
