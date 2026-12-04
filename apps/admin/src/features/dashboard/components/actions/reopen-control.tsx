import { color, radius, spacing } from '@khabir/ui-tokens';
import { useState } from 'react';

import { formInput, formLabel } from '../../styles';

import type { OnAction } from '../../types';

import { GhostBtn, HintText } from '@/components/ui';

/**
 * SUPER ADMIN exceptional reopen (approved Phase-C lifecycle).
 *
 * Rejected → pending on the SAME request / technician / conversation /
 * history. The server requires a reason (4–500 chars), audits the actor,
 * action, timestamp and reason, and rejects every other source state.
 * The control is hidden for every other role; the API enforces this too.
 */
export function ReopenControl({ requestId, onAction }: { requestId: string; onAction: OnAction }) {
  const [reason, setReason] = useState('');
  const trimmed = reason.trim();
  const valid = trimmed.length >= 4 && trimmed.length <= 500;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: spacing[2],
        border: `1px solid ${color.border.default}`,
        borderRadius: radius.sm,
        padding: spacing[3],
        backgroundColor: color.surface.subtle,
      }}
    >
      <HintText>
        إعادة الفتح استثنائية لمدير النظام الأعلى فقط. يعود الطلب إلى «بانتظار القبول» بنفس الفني
        والمحادثة والسجل، وتُسجَّل هوية المدير والسبب في سجل التدقيق.
      </HintText>
      <label style={formLabel} htmlFor={`reopen-reason-${requestId}`}>
        سبب إعادة الفتح (مطلوب)
      </label>
      <input
        id={`reopen-reason-${requestId}`}
        type="text"
        dir="auto"
        style={formInput}
        value={reason}
        maxLength={500}
        onChange={(event) => setReason(event.target.value)}
        placeholder="اذكر سبب إعادة فتح الطلب…"
      />
      <GhostBtn
        disabled={!valid}
        onClick={() =>
          onAction(
            `/admin/service-requests/${requestId}/reopen`,
            { reason: trimmed },
            'تمت إعادة فتح الطلب بنجاح',
            'تأكيد إعادة فتح الطلب المرفوض؟ سيعود إلى قائمة الانتظار بنفس الفني.',
          )
        }
      >
        إعادة فتح الطلب
      </GhostBtn>
    </div>
  );
}
