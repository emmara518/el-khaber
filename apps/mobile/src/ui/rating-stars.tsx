import { color, spacing, typography } from '@khabir/ui-tokens';
import { StyleSheet, Text, View } from 'react-native';


import { Icon } from './icon';
import { ratingSpokenLabel } from './rating-label';
import { fontFamily } from './typography';

import { formatArDecimal, formatArNumber } from '@/lib/api-format';

interface RatingStarsProps {
  rating: number;
  reviewCount: number;
  size?: 'sm' | 'md';
  /** Hide the "(count)" suffix (e.g. inside a single review row). */
  showCount?: boolean;
  /** Render for a dark (navy) surface: light value/count colours. */
  onDark?: boolean;
}

/**
 * Gold star + rating + review count. Matches the technician card
 * style in the reference design.
 */
export function RatingStars({
  rating,
  reviewCount,
  size = 'md',
  showCount = true,
  onDark = false,
}: RatingStarsProps) {
  const fontSize = size === 'sm' ? typography.size.caption : typography.size.body;
  const valueColor = onDark ? color.surface.base : color.text.primary;
  const countColor = onDark ? color.brand.goldSoft : color.text.secondary;
  const spoken = ratingSpokenLabel(rating, reviewCount, showCount);
  return (
    <View accessibilityRole="text" accessibilityLabel={spoken} style={styles.row}>
      <Icon name="star" size={fontSize === typography.size.caption ? 13 : 15} color={color.brand.gold} accessible={false} />
      <Text style={[styles.rating, { fontSize, color: valueColor }]}>
        {formatArDecimal(rating, 1)}
      </Text>
      {showCount ? (
        <Text style={[styles.count, { fontSize, color: countColor }]}>
          ({formatArNumber(reviewCount)})
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
  },
  rating: {
    fontFamily: fontFamily.semibold,
  },
  count: {
    fontFamily: fontFamily.regular,
  },
});
