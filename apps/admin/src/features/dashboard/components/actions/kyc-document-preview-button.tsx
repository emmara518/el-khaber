import { spacing } from '@khabir/ui-tokens';
import { useState } from 'react';

import { isSafeKycPreviewUrl } from '../../kyc-preview';

import { GhostBtn, HintText } from '@/components/ui';
import { AdminApi, AdminApiError } from '@/lib/admin-api';

export function KycDocumentPreviewButton({
  documentId,
  documentTypeAr,
}: {
  documentId: string;
  documentTypeAr: string;
}) {
  const [busy, setBusy] = useState(false);
  const [errorAr, setErrorAr] = useState<string | null>(null);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: spacing[1] }}>
      <GhostBtn
        disabled={busy}
        title={`فتح ${documentTypeAr} في تبويب جديد (رابط مؤقت)`}
        onClick={() => {
          setBusy(true);
          setErrorAr(null);
          AdminApi.get<{ downloadUrl?: string }>(`/admin/kyc/documents/${documentId}/url`)
            .then((data) => {
              const url = data.downloadUrl ?? '';
              if (!isSafeKycPreviewUrl(url)) {
                setErrorAr('رابط المعاينة غير صالح أو غير متاح في هذه البيئة');
                return;
              }
              window.open(url, '_blank', 'noopener,noreferrer');
            })
            .catch((err: unknown) => {
              setErrorAr(
                err instanceof AdminApiError && err.status === 404
                  ? 'المستند غير متاح للمعاينة'
                  : err instanceof AdminApiError
                    ? err.messageAr
                    : 'تعذر تحميل رابط المعاينة',
              );
            })
            .finally(() => {
              setBusy(false);
            });
        }}
      >
        {busy ? 'جارٍ التحضير…' : 'معاينة المستند'}
      </GhostBtn>
      {errorAr !== null ? <HintText>{errorAr}</HintText> : null}
    </div>
  );
}
