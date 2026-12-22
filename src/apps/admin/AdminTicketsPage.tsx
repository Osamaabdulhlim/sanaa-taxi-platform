import { useMemo, useState } from 'react';
import { CheckCircle2, LifeBuoy, Link2, Save, X } from 'lucide-react';
import { useAdminStore } from '../../store';
import type { SupportTicket, SupportTicketStatus } from '../../types';
import {
  formatDateTimeAr,
  TICKET_CATEGORY_LABELS,
  TICKET_PRIORITY_LABELS,
  TICKET_PRIORITY_STYLES,
  TICKET_STATUS_LABELS,
  TICKET_STATUS_STYLES,
} from './adminLabels';

const STATUS_OPTIONS: SupportTicketStatus[] = ['open', 'in_progress', 'resolved', 'closed'];

export default function AdminTicketsPage() {
  const supportTickets = useAdminStore((s) => s.supportTickets);
  const drivers = useAdminStore((s) => s.drivers);
  const passengers = useAdminStore((s) => s.passengers);
  const isMutating = useAdminStore((s) => s.isMutating);
  const updateSupportTicketStatus = useAdminStore((s) => s.updateSupportTicketStatus);
  const openTripDetails = useAdminStore((s) => s.openTripDetails);

  const [statusFilter, setStatusFilter] = useState<'ALL' | SupportTicketStatus>('ALL');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [nextStatus, setNextStatus] = useState<SupportTicketStatus>('in_progress');
  const [resolutionNote, setResolutionNote] = useState('');

  const ownerNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of drivers) {
      map.set(d.id, `${d.profile?.fullName ?? 'سائق'} (سائق)`);
    }
    for (const p of passengers) {
      map.set(p.id, `${p.profile?.fullName ?? 'راكب'} (راكب)`);
    }
    return map;
  }, [drivers, passengers]);

  const filteredTickets = useMemo(
    () =>
      statusFilter === 'ALL'
        ? supportTickets
        : supportTickets.filter((t) => t.status === statusFilter),
    [supportTickets, statusFilter],
  );

  const selectedTicket: SupportTicket | null = useMemo(
    () => supportTickets.find((t) => t.id === selectedTicketId) ?? null,
    [supportTickets, selectedTicketId],
  );

  const openTicket = (ticket: SupportTicket) => {
    setSelectedTicketId(ticket.id);
    setNextStatus(ticket.status);
    setResolutionNote(ticket.resolutionNote ?? '');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;
    const ok = await updateSupportTicketStatus(
      selectedTicket.id,
      nextStatus,
      resolutionNote,
    );
    if (ok) {
      setSelectedTicketId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-black text-[#1E293B]">تذاكر الدعم الفني</h1>
          <p className="text-sm text-slate-600">
            متابعة شكاوى وبلاغات السائقين والركاب وتحديث حالة المعالجة وملاحظة الحل.
          </p>
        </div>
        <span className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700">
          إجمالي التذاكر: <span dir="ltr" className="tabular-nums">{filteredTickets.length}</span>
        </span>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
            statusFilter === 'ALL'
              ? 'bg-[#1E293B] text-[#FACC15]'
              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
          }`}
        >
          الكل ({supportTickets.length})
        </button>
        {STATUS_OPTIONS.map((status) => {
          const count = supportTickets.filter((t) => t.status === status).length;
          return (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                statusFilter === status
                  ? 'bg-[#1E293B] text-[#FACC15]'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {TICKET_STATUS_LABELS[status]} ({count})
            </button>
          );
        })}
      </div>

      {/* Tickets List */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {filteredTickets.length === 0 ? (
          <div className="col-span-full flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <LifeBuoy className="h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-600">
              لا توجد تذاكر ضمن هذه الحالة حالياً.
            </p>
          </div>
        ) : (
          filteredTickets.map((ticket) => (
            <div
              key={ticket.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-300"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${TICKET_STATUS_STYLES[ticket.status]}`}
                  >
                    {TICKET_STATUS_LABELS[ticket.status]}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${TICKET_PRIORITY_STYLES[ticket.priority]}`}
                  >
                    الأولوية: {TICKET_PRIORITY_LABELS[ticket.priority]}
                  </span>
                </div>

                <h2 className="mt-2.5 text-sm font-black text-[#1E293B]">{ticket.subject}</h2>
                <p className="mt-1 line-clamp-2 text-xs text-slate-600">{ticket.message}</p>

                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                  <span>
                    المرسل:{' '}
                    <strong className="text-[#1E293B]">
                      {ownerNameMap.get(ticket.createdById) ?? ticket.createdByRole}
                    </strong>
                  </span>
                  <span>التصنيف: {TICKET_CATEGORY_LABELS[ticket.category]}</span>
                  <span>{formatDateTimeAr(ticket.createdAt)}</span>
                </div>

                {ticket.resolutionNote ? (
                  <div className="mt-3 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-900">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16A34A]" />
                    <p>{ticket.resolutionNote}</p>
                  </div>
                ) : null}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
                {ticket.tripId ? (
                  <button
                    type="button"
                    onClick={() => openTripDetails(ticket.tripId!)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:underline"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    الرحلة:{' '}
                    <span dir="ltr" className="font-mono">
                      {ticket.tripId}
                    </span>
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-400">غير مرتبطة برحلة</span>
                )}

                <button
                  type="button"
                  onClick={() => openTicket(ticket)}
                  className="rounded-xl bg-[#1E293B] px-3.5 py-1.5 text-xs font-bold text-[#FACC15] hover:bg-slate-800"
                >
                  معالجة / تحديث
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Ticket Detail & Update Modal */}
      {selectedTicket ? (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 bg-[#1E293B] px-5 py-4 text-white">
              <div>
                <h2 className="text-base font-black">معالجة تذكرة الدعم</h2>
                <p className="text-xs text-slate-300">
                  <span dir="ltr" className="font-mono">
                    {selectedTicket.id}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTicketId(null)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="space-y-4 p-5">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
                <p className="font-black text-[#1E293B]">{selectedTicket.subject}</p>
                <p className="mt-1.5 leading-relaxed text-slate-700">{selectedTicket.message}</p>
                <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-slate-500">
                  <span>
                    المرسل: {ownerNameMap.get(selectedTicket.createdById) ?? selectedTicket.createdByRole}
                  </span>
                  <span>التصنيف: {TICKET_CATEGORY_LABELS[selectedTicket.category]}</span>
                  <span>الأولوية: {TICKET_PRIORITY_LABELS[selectedTicket.priority]}</span>
                </div>
              </div>

              {selectedTicket.tripId ? (
                <button
                  type="button"
                  onClick={() => {
                    const id = selectedTicket.tripId!;
                    setSelectedTicketId(null);
                    openTripDetails(id);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800 hover:bg-blue-100"
                >
                  <Link2 className="h-4 w-4" />
                  فتح تفاصيل الرحلة المرتبطة ({selectedTicket.tripId})
                </button>
              ) : null}

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">تحديث الحالة</span>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as SupportTicketStatus)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold text-[#1E293B] outline-none focus:border-[#1E293B]"
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {TICKET_STATUS_LABELS[status]} ({status})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-bold text-slate-700">ملاحظة الحل / الرد الإداري</span>
                <textarea
                  rows={3}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="اكتب ملخص الإجراء المتخذ أو الرد على صاحب التذكرة..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs text-[#1E293B] outline-none focus:border-[#1E293B]"
                />
              </label>

              <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setSelectedTicketId(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={isMutating}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E293B] px-5 py-2 text-xs font-bold text-[#FACC15] hover:bg-slate-800 disabled:opacity-60"
                >
                  <Save className="h-4 w-4" />
                  {isMutating ? 'جاري الحفظ...' : 'حفظ التحديث'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
