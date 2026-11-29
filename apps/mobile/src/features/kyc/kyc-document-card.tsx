/**
 * One KYC document card.
 *
 * States: missing / confirmed / optional / picked-preview / uploading /
 * confirming / error. Editable only while the submission is a draft;
 * otherwise the card is a read-only record of the server state.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { KYC_DOCUMENT_COPY, type KycDocumentMeta, type KycDocumentType } from './kyc-types';

import type { KycDocUiState, KycDocumentSource } from './use-kyc-view-model';

import { ActionButton, Card, Icon, type IconName } from '@/ui';
import { type } from '@/ui/typography';


const DOCUMENT_ICON: Record<KycDocumentType, IconName> = {
  national_id_front: 'credit-card',
  national_id_back: 'credit-card',
  selfie: 'user',
  commercial_register: 'file-text',
};

interface KycDocumentCardProps {
  type: KycDocumentType;
  required: boolean;
  meta: KycDocumentMeta | null;
  ui: KycDocUiState;
  editable: boolean;
  disabled: boolean;
  onPick: (type: KycDocumentType, source: KycDocumentSource) => void;
  onUpload: (type: KycDocumentType) => void;
  onClear: (type: KycDocumentType) => void;
}

export function KycDocumentCard({
  type,
  required,
  meta,
  ui,
  editable,
  disabled,
  onPick,
  onUpload,
  onClear,
}: KycDocumentCardProps) {
  const [choosingReplacement, setChoosingReplacement] = useState(false);
  const copy = KYC_DOCUMENT_COPY[type];
  const confirmed = meta !== null && meta.confirmedAt !== null;
  const working = ui.phase === 'uploading' || ui.phase === 'confirming';
  const picking = ui.phase === 'picking';
  const locked = disabled || working;

  function choose(source: KycDocumentSource) {
    setChoosingReplacement(false);
    onPick(type, source);
  }

  const sourceButtons = (
    <View style={styles.sourceRow}>
      <ActionButton
        variant="secondary"
        icon="camera"
        label="الكاميرا"
        accessibilityLabel={`التقاط ${copy.titleAr} بالكاميرا`}
        disabled={locked || picking}
        onPress={() => choose('camera')}
        style={styles.sourceAction}
      />
      <ActionButton
        variant="secondary"
        icon="image"
        label="المعرض"
        accessibilityLabel={`اختيار ${copy.titleAr} من المعرض`}
        disabled={locked || picking}
        onPress={() => choose('library')}
        style={styles.sourceAction}
      />
    </View>
  );

  return (
    <Card background={color.surface.base} padded style={styles.card}>
      <View style={styles.header}>
        <View style={styles.iconTile}>
          <Icon name={DOCUMENT_ICON[type]} size={20} color={color.brand.navy} />
        </View>
        <View style={styles.headerCopy}>
          <Text style={styles.title}>{copy.titleAr}</Text>
          <Text style={styles.hint}>
            {copy.hintAr}
            {required ? '' : ' هذا المستند اختياري.'}
          </Text>
        </View>
        {confirmed ? (
          <View style={[styles.statePill, styles.statePillConfirmed]}>
            <Icon name="check" size={12} color={color.success.ink} />
            <Text style={[styles.statePillText, { color: color.success.ink }]}>مؤكد</Text>
          </View>
        ) : (
          <View
            style={[
              styles.statePill,
              { backgroundColor: required ? color.brand.goldSoft : color.surface.subtle },
            ]}
          >
            <Text
              style={[
                styles.statePillText,
                { color: required ? color.warning.ink : color.text.secondary },
              ]}
            >
              {required ? 'مطلوب' : 'اختياري'}
            </Text>
          </View>
        )}
      </View>

      {ui.photo !== null ? (
        <View style={styles.previewWrap}>
          <Image
            source={{ uri: ui.photo.uri }}
            style={styles.preview}
            resizeMode="contain"
            accessibilityLabel={`معاينة محلية لمستند ${copy.titleAr}`}
          />
          <Text style={styles.previewNote}>معاينة محلية — لم يُرفع بعد</Text>
        </View>
      ) : null}

      {ui.error !== null ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {ui.error}
        </Text>
      ) : null}

      {!editable ? (
        <View style={styles.readOnlyRow}>
          <Icon
            name={confirmed ? 'check-circle' : 'info'}
            size={16}
            color={confirmed ? color.success.ink : color.text.secondary}
          />
          <Text style={styles.readOnlyText}>
            {confirmed
              ? 'تم رفع هذا المستند بنجاح.'
              : 'ابدأ التحقق لإضافة هذا المستند.'}
          </Text>
        </View>
      ) : ui.photo !== null ? (
        <>
          <ActionButton
            label={ui.phase === 'error' ? 'إعادة محاولة الرفع' : 'رفع المستند'}
            loadingLabel={ui.phase === 'confirming' ? 'جارٍ تأكيد المستند' : 'جارٍ رفع المستند'}
            loading={working}
            icon="upload-cloud"
            disabled={locked}
            onPress={() => onUpload(type)}
          />
          <ActionButton
            variant="secondary"
            label="تغيير الصورة"
            accessibilityLabel={`تغيير صورة ${copy.titleAr}`}
            disabled={locked}
            onPress={() => onClear(type)}
          />
        </>
      ) : confirmed ? (
        <>
          <View style={styles.confirmedRow}>
            <Icon name="check-circle" size={18} color={color.success.ink} />
            <Text style={styles.confirmedText}>تم رفع المستند بنجاح.</Text>
          </View>
          {choosingReplacement ? (
            <>
              {sourceButtons}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`إلغاء استبدال ${copy.titleAr}`}
                onPress={() => setChoosingReplacement(false)}
                style={({ pressed }) => [styles.cancelAction, pressed && styles.pressed]}
              >
                <Text style={styles.cancelActionText}>إلغاء</Text>
              </Pressable>
            </>
          ) : (
            <ActionButton
              variant="secondary"
              icon="repeat"
              label="استبدال المستند"
              accessibilityLabel={`استبدال ${copy.titleAr}`}
              disabled={disabled}
              onPress={() => setChoosingReplacement(true)}
            />
          )}
        </>
      ) : (
        <>
          {picking ? (
            <View style={styles.readOnlyRow}>
              <ActivityIndicator
                size="small"
                color={color.brand.navy}
                accessibilityLabel="جارٍ فتح الصور"
              />
              <Text style={styles.readOnlyText}>جارٍ فتح الصور…</Text>
            </View>
          ) : null}
          {sourceButtons}
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing[3] },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  iconTile: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: color.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCopy: { flex: 1, gap: spacing[1] },
  title: {
    ...type.cardTitle,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  hint: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  statePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
    borderRadius: radius.pill,
    paddingHorizontal: spacing[2] + 2,
    paddingVertical: spacing[1],
  },
  statePillConfirmed: { backgroundColor: color.success.soft },
  statePillText: { ...type.label, writingDirection: 'rtl' },
  previewWrap: { gap: spacing[1] },
  preview: {
    width: '100%',
    height: 220,
    borderRadius: radius.md,
    backgroundColor: color.surface.subtle,
  },
  previewNote: {
    ...type.caption,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  error: {
    ...type.body,
    color: color.error.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  readOnlyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
  },
  readOnlyText: {
    ...type.body,
    color: color.text.secondary,
    textAlign: 'right',
    writingDirection: 'rtl',
    flex: 1,
  },
  confirmedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    backgroundColor: color.success.soft,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  confirmedText: {
    ...type.body,
    color: color.success.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
    flex: 1,
  },
  sourceRow: { flexDirection: 'row', gap: spacing[2] },
  sourceAction: { flex: 1 },
  cancelAction: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  cancelActionText: {
    ...type.label,
    color: color.text.secondary,
    writingDirection: 'rtl',
  },
  pressed: { opacity: 0.7 },
});
