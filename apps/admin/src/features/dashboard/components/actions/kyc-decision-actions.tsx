import { spacing } from '@khabir/ui-tokens';
import { useState } from 'react';

import { formInput, formLabel } from '../../styles';

import type { OnAction } from '../../types';

import { GhostBtn, HintText } from '@/components/ui';

export function KycDecisionActions({
  submissionId,
  status,
  onAction,
}: {
  submissionId: string;
  status: string;
  onAction: OnAction;
}) {
  const [reason, setReason] = useState('');
  const [armed, setArmed] = useState(false);
  const decided = status !== 'pending';
  const trimmedReason = reason.trim();
  const reasonShort = trimmedReason.length < 4;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[2], minWidth: 260 }}>
      <div style={{ display: 'flex', gap: spacing[2], flexWrap: 'wrap' }}>
        <GhostBtn
          disabled={decided}
          onClick={() =>
            onAction(
              `/admin/kyc/submissions/${submissionId}/approve`,
              undefined,
              'تم اعتماد طلب التوثيق وتحويل ملف الحساب إلى «موثق»',
              'سيتم اعتماد توثيق الهوية وتحويل ملف المستخدم إلى «موثق». متابعة؟',
            )
          }
        >
          قبول
        </GhostBtn>
        <GhostBtn
          danger
          disabled={decided}
          onClick={() => {
            setReason('');
            setArmed(!armed);
          }}
        >
          رفض
        </GhostBtn>
      </div>
      {armed && !decided ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[1] }}>
          <label style={formLabel} htmlFor={`kyc-reason-${submissionId}`}>
            سبب الرفض (إلزامي، يُحفظ في السجل ويُرسل للمستخدم)
          </label>
          <input
            id={`kyc-reason-${submissionId}`}
            style={formInput}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="مثال: صورة الهوية غير واضحة"
            maxLength={500}
          />
          {reasonShort ? <HintText>السبب مطلوب (٤ أحرف على الأقل).</HintText> : null}
          <div style={{ display: 'flex', gap: spacing[2], flexWrap: 'wrap' }}>
            <GhostBtn
              danger
              disabled={reasonShort}
              onClick={() =>
                onAction(
                  `/admin/kyc/submissions/${submissionId}/reject`,
                  { reason: trimmedReason },
                  `تم رفض طلب التوثيق · السبب: ${trimmedReason}`,
                  `سيتم رفض طلب التوثيق للسبب: «${trimmedReason}» وإبلاغ المستخدم. متابعة؟`,
                )
              }
            >
              تأكيد الرفض مع السبب
            </GhostBtn>
            <GhostBtn
              onClick={() => {
                setArmed(false);
                setReason('');
              }}
            >
              تراجع
            </GhostBtn>
          </div>
        </div>
      ) : null}
      {decided ? <HintText>تم البت في هذا الطلب، ولا يمكن تكرار القرار.</HintText> : null}
    </div>
  );
}
