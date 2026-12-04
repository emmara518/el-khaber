/**
 * View-model hook for the customer rating form.
 *
 * Owns selection state + submission lifecycle with a duplicate guard:
 * while submitting (or after success) further submits are ignored.
 * Canonical tags are fetched from the server (WP-2C); selection is by
 * tag UUID. Accepts a data-source override for error-path QA.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';

import { toUserMessage } from '../../../lib/api-error';

import { ApiRatingDataSource } from './api-rating-data-source';
import {
  toggleTag,
  validateProblemResolved,
  validateRating,
  type RatingDataSource,
  type ReviewTag,
} from './rating-types';

export type RatingSubmitStatus = 'idle' | 'submitting' | 'success' | 'error';
export type RatingTagsStatus = 'loading' | 'loaded' | 'error';

export interface RatingViewModel {
  stars: number | null;
  selectStars: (stars: number) => void;
  availableTags: ReadonlyArray<ReviewTag>;
  tagsStatus: RatingTagsStatus;
  selectedTagIds: ReadonlyArray<string>;
  toggleTagId: (tagId: string) => void;
  comment: string;
  setComment: (text: string) => void;
  /** "Problem solved? Yes/No" (docs/03 §14) — null until answered. */
  problemResolved: boolean | null;
  setProblemResolved: (value: boolean) => void;
  /** Both required steps (stars + yes/no) answered → submit unlocked. */
  canSubmit: boolean;
  fieldError: string | null;
  submitStatus: RatingSubmitStatus;
  submitError: string | null;
  submit: () => void;
  retry: () => void;
}

export function useRatingViewModel(
  input: { requestId: string; technicianId: string },
  source?: RatingDataSource,
): RatingViewModel {
  const dataSource = useMemo<RatingDataSource>(
    () => source ?? new ApiRatingDataSource(),
    [source],
  );

  const [stars, setStars] = useState<number | null>(null);
  const [availableTags, setAvailableTags] = useState<ReadonlyArray<ReviewTag>>([]);
  const [tagsStatus, setTagsStatus] = useState<RatingTagsStatus>('loading');
  const [selectedTagIds, setSelectedTagIds] = useState<ReadonlyArray<string>>([]);
  const [comment, setComment] = useState('');
  const [problemResolved, setProblemResolvedState] = useState<boolean | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitStatus, setSubmitStatus] = useState<RatingSubmitStatus>('idle');
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setTagsStatus('loading');
    void (async () => {
      try {
        const tags = await dataSource.listTags();
        if (!active) return;
        setAvailableTags(tags);
        setTagsStatus('loaded');
      } catch {
        if (!active) return;
        setAvailableTags([]);
        setTagsStatus('error');
      }
    })();
    return () => {
      active = false;
    };
  }, [dataSource]);

  const selectStars = useCallback((value: number) => {
    setStars(value);
    setFieldError(null);
  }, []);

  const setProblemResolved = useCallback((value: boolean) => {
    setProblemResolvedState(value);
    setFieldError(null);
  }, []);

  const toggleTagId = useCallback((tagId: string) => {
    setSelectedTagIds((current) => toggleTag(current, tagId));
  }, []);

  const submit = useCallback(() => {
    // Duplicate guard: ignore while submitting or after success.
    if (submitStatus === 'submitting' || submitStatus === 'success') return;
    // Required steps: stars + the yes/no answer (docs/03 §14).
    const error = validateRating(stars) ?? validateProblemResolved(problemResolved);
    setFieldError(error);
    if (error !== null || stars === null || problemResolved === null) return;
    setSubmitStatus('submitting');
    setSubmitError(null);
    const selected = stars;
    const resolved = problemResolved;
    void (async () => {
      try {
        await dataSource.submitRating({
          requestId: input.requestId,
          technicianId: input.technicianId,
          stars: selected,
          problemResolved: resolved,
          tagIds: selectedTagIds,
          commentAr: comment.trim(),
        });
        setSubmitStatus('success');
      } catch (err) {
        setSubmitError(toUserMessage(err, 'فشل إرسال التقييم'));
        setSubmitStatus('error');
      }
    })();
  }, [submitStatus, stars, problemResolved, selectedTagIds, comment, dataSource, input.requestId, input.technicianId]);

  const retry = useCallback(() => {
    setSubmitStatus('idle');
    setSubmitError(null);
  }, []);

  return {
    stars,
    selectStars,
    availableTags,
    tagsStatus,
    selectedTagIds,
    toggleTagId,
    comment,
    setComment,
    problemResolved,
    setProblemResolved,
    canSubmit: stars !== null && problemResolved !== null,
    fieldError,
    submitStatus,
    submitError,
    submit,
    retry,
  };
}
