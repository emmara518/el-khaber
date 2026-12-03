/**
 * Add-to-favorites toggle (heart) for the technician profile screen.
 *
 * The initial state comes from the server (GET /favorites lookup) — the
 * heart never invents its state. Tapping flips optimistically for
 * immediate feedback; a failed add/remove is rolled back with an honest
 * inline error (no silent data loss). Unknown/favoritable-target
 * failures surface the canonical Arabic copy.
 */

import { color, radius, spacing } from '@khabir/ui-tokens';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { toUserMessage } from '../../../lib/api-error';
import { ApiFavoritesDataSource } from '../../favorites/api-favorites-data-source';

import type { FavoritesDataSource } from '../../favorites/favorites-types';

import { Icon } from '@/ui/icon';
import { type } from '@/ui/typography';

type ToggleStatus = 'checking' | 'ready' | 'busy';

export function FavoriteTechnicianToggle({
  technicianId,
  source,
}: {
  technicianId: string;
  source?: FavoritesDataSource;
}) {
  const [favorites] = useState(() => source ?? new ApiFavoritesDataSource());
  const [status, setStatus] = useState<ToggleStatus>('checking');
  const [favorited, setFavorited] = useState(false);
  const [favoriteId, setFavoriteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('checking');
    setFavorited(false);
    setFavoriteId(null);
    favorites
      .findFavoriteFor({ technicianId })
      .then((existing) => {
        if (cancelled) return;
        setFavorited(existing !== null);
        setFavoriteId(existing?.id ?? null);
        setStatus('ready');
      })
      .catch(() => {
        // The heart must not invent state it cannot verify: stay disabled.
        if (cancelled) return;
        setStatus('checking');
      });
    return () => {
      cancelled = true;
    };
  }, [favorites, technicianId]);

  const toggle = () => {
    if (status === 'busy') return;
    const nextFavorited = !favorited;
    const previousId = favoriteId;
    // Optimistic flip; the server call decides the truth.
    setStatus('busy');
    setFavorited(nextFavorited);
    setError(null);
    void (async () => {
      try {
        if (nextFavorited) {
          const created = await favorites.addTechnician({ technicianId });
          setFavoriteId(created.id);
          setStatus('ready');
        } else {
          if (previousId === null) {
            // Nothing to remove: revert honestly (state was already truthful).
            setFavorited(false);
            setStatus('ready');
            return;
          }
          await favorites.remove({ favoriteId: previousId });
          setFavoriteId(null);
          setStatus('ready');
        }
      } catch (err) {
        setFavorited(!nextFavorited);
        setFavoriteId(previousId);
        setError(toUserMessage(err, 'تعذر تحديث المفضلة. حاول مرة أخرى.'));
        setStatus('ready');
      }
    })();
  };

  const label = favorited ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة';
  const disabled = status !== 'ready';

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled, busy: status === 'busy' }}
        aria-disabled={disabled || undefined}
        onPress={toggle}
        disabled={disabled}
        style={({ pressed }) => [
          styles.heart,
          favorited && styles.heartActive,
          disabled && styles.heartDisabled,
          pressed && styles.pressed,
        ]}
      >
        <Icon
          name="heart"
          size={20}
          color={favorited ? color.brand.navy : color.surface.base}
        />
      </Pressable>
      {error !== null ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignSelf: 'flex-start',
    gap: spacing[1],
  },
  heart: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartActive: {
    backgroundColor: color.brand.gold,
    borderColor: color.brand.gold,
  },
  heartDisabled: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.75,
  },
  error: {
    maxWidth: 220,
    ...type.caption,
    color: color.surface.base,
    textAlign: 'right',
    writingDirection: 'rtl',
  },
});
