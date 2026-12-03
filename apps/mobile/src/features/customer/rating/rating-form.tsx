/**
 * Customer rating form (Batch E + resolution feedback).
 *
 * "قيّم تجربتك": 1–5 stars (required, filled vs. outline + text
 * label — never color alone), the required "هل تم حل المشكلة؟"
 * yes/no answer (docs/03 §14 — after the comment step, before
 * submit), optional tags, optional comment. Submit stays disabled
 * until the required steps are answered; submission errors offer
 * retry with input preserved.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';


import { RATING_LABELS_AR, type RatingDataSource } from './rating-types';
import { useRatingViewModel } from './use-rating-view-model';

import { BrandImage } from '@/ui/brand-image';
import { Chip } from '@/ui/chip';
import { Icon } from '@/ui/icon';
import { type } from '@/ui/typography';

export function RatingForm({
  requestId,
  technicianId,
  technicianNameAr,
  source,
}: {
  requestId: string;
  technicianId: string;
  technicianNameAr: string;
  source?: RatingDataSource;
}) {
  const vm = useRatingViewModel({ requestId, technicianId }, source);

  if (vm.submitStatus === 'success') {
    return (
      <View
        accessibilityRole="text"
        accessibilityLabel="تم إرسال تقييمك بنجاح. شكرًا لك."
        style={styles.done}
      >
        <View style={styles.doneScene}>
          <BrandImage name="rate-us" size={116} />
        </View>
        <Text style={styles.doneTitle}>تم إرسال تقييمك بنجاح</Text>
        <Text style={styles.doneBody}>شكرًا لك — تقييمك يساعد عملاء آخرين على الاختيار بثقة.</Text>
      </View>
    );
  }

  const submitting = vm.submitStatus === 'submitting';
  // Required steps (docs/03 §14): stars + the yes/no answer.
  const disabledSubmit = submitting || !vm.canSubmit;

  return (
    <View style={styles.root}>
      <Text style={styles.heading}>قيّم تجربتك مع {technicianNameAr}</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="اختيار التقييم بالنجوم" style={styles.stars}>
        {[1, 2, 3, 4, 5].map((value) => {
          const selected = vm.stars !== null && value <= vm.stars;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityLabel={`${value} من ٥: ${RATING_LABELS_AR[value]}${vm.stars === value ? '، محدد حاليًا' : ''}`}
              accessibilityState={{ selected: vm.stars === value, checked: vm.stars === value }}
              aria-checked={vm.stars === value}
              onPress={() => vm.selectStars(value)}
              disabled={submitting}
              style={({ pressed }) => [styles.star, pressed && !submitting && styles.pressed]}
            >
              <Icon
                name="star"
                size={34}
                color={selected ? color.brand.gold : color.border.default}
              />
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.ratingLabel}>
        {vm.stars !== null ? RATING_LABELS_AR[vm.stars] : 'اختر عدد النجوم'}
      </Text>
      {vm.fieldError !== null ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {vm.fieldError}
        </Text>
      ) : null}

      {vm.tagsStatus === 'loaded' && vm.availableTags.length > 0 ? (
        <>
          <Text style={styles.groupLabel}>ما الذي أعجبك؟ (اختياري)</Text>
          <View style={styles.tags}>
            {vm.availableTags.map((tag) => {
              const on = vm.selectedTagIds.includes(tag.id);
              return (
                <Chip
                  key={tag.id}
                  label={tag.labelAr}
                  selectionMode="multiple"
                  selected={on}
                  disabled={submitting}
                  accessibilityLabel={`وسم: ${tag.labelAr}${on ? '، محدد' : ''}`}
                  onPress={() => vm.toggleTagId(tag.id)}
                />
              );
            })}
          </View>
        </>
      ) : null}

      <TextInput
        accessibilityLabel="تعليق إضافي، اختياري"
        placeholder="تعليق إضافي (اختياري)…"
        placeholderTextColor={color.text.secondary}
        value={vm.comment}
        onChangeText={vm.setComment}
        style={[styles.input, styles.multiline]}
        textAlign="right"
        multiline
        numberOfLines={3}
        editable={!submitting}
      />

      {/* Required step (docs/03 §14): "Problem solved? Yes/No" — radio
          semantics, selected state is announced (never colour-only). */}
      <View accessibilityRole="radiogroup" accessibilityLabel="هل تم حل المشكلة؟" style={styles.yesNo}>
        {([true, false] as const).map((resolved) => {
          const selected = vm.problemResolved === resolved;
          const label = resolved ? 'نعم، تم حل المشكلة' : 'لا، لم يتم حل المشكلة';
          return (
            <Pressable
              key={resolved ? 'yes' : 'no'}
              accessibilityRole="radio"
              accessibilityLabel={`${label}${selected ? '، محدد حاليًا' : ''}`}
              accessibilityState={{ selected, checked: selected }}
              aria-checked={selected}
              onPress={() => vm.setProblemResolved(resolved)}
              disabled={submitting}
              style={({ pressed }) => [
                styles.yesNoOption,
                selected && styles.yesNoSelected,
                pressed && !submitting && styles.pressed,
              ]}
            >
              <Text style={[styles.yesNoText, selected && styles.yesNoTextSelected]}>
                {resolved ? 'نعم' : 'لا'}
              </Text>
              {selected ? <Icon name="check" size={16} color={color.brand.navy} accessibilityLabel="محدد" /> : null}
            </Pressable>
          );
        })}
      </View>

      {vm.submitStatus === 'error' ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {vm.submitError}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="إرسال التقييم"
        accessibilityState={{ disabled: disabledSubmit, busy: submitting }}
        onPress={vm.submit}
        disabled={disabledSubmit}
        style={({ pressed }) => [styles.submit, disabledSubmit && styles.disabled, pressed && !disabledSubmit && styles.pressed]}
      >
        {submitting ? (
          <ActivityIndicator color={color.surface.base} />
        ) : (
          <Text style={styles.submitText}>إرسال التقييم</Text>
        )}
      </Pressable>
      {vm.submitStatus === 'error' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إعادة محاولة إرسال التقييم"
          onPress={() => {
            vm.retry();
            vm.submit();
          }}
          style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
        >
          <Text style={styles.retryText}>إعادة المحاولة</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing[3],
  },
  heading: {
    ...type.h3,
    color: color.text.primary,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  stars: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing[1],
  },
  star: {
    minHeight: 48,
    minWidth: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  ratingLabel: {
    ...type.bodyMedium,
    color: color.text.primary,
    textAlign: 'center',
  },
  error: {
    ...type.body,
    color: color.error.ink,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  groupLabel: {
    ...type.bodyMedium,
    color: color.text.primary,
    textAlign: 'right',
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  input: {
    borderWidth: 1,
    borderColor: color.border.default,
    borderRadius: radius.md,
    backgroundColor: color.surface.base,
    color: color.text.primary,
    ...type.body,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  multiline: {
    minHeight: 96,
    textAlignVertical: 'top',
  },
  yesNo: {
    flexDirection: 'row',
    gap: spacing[2],
  },
  yesNoOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing[1],
    backgroundColor: color.surface.base,
    borderWidth: 1,
    borderColor: color.border.default,
    borderRadius: radius.md,
    minHeight: 48,
  },
  yesNoSelected: {
    borderWidth: 2,
    borderColor: color.brand.navy,
  },
  yesNoText: {
    ...type.bodyMedium,
    color: color.text.secondary,
  },
  yesNoTextSelected: {
    color: color.text.primary,
  },
  submit: {
    backgroundColor: color.brand.navy,
    borderRadius: radius.md,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.6,
  },
  submitText: {
    ...type.button,
    color: color.surface.base,
  },
  retry: {
    borderWidth: 1,
    borderColor: color.border.default,
    backgroundColor: color.surface.base,
    borderRadius: radius.md,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryText: {
    ...type.bodyMedium,
    color: color.brand.navy,
  },
  done: {
    alignItems: 'center',
    gap: spacing[2],
    paddingVertical: spacing[4],
  },
  doneBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: color.success.soft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneScene: {
    width: '100%',
    height: 140,
    borderRadius: radius.lg,
    backgroundColor: color.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTitle: {
    ...type.h3,
    color: color.text.primary,
  },
  doneBody: {
    ...type.body,
    color: color.text.secondary,
    textAlign: 'center',
  },
});
