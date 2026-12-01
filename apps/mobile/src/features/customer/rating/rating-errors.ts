/**
 * Rating error types shared by the real and mock adapters.
 *
 * Lives apart from `mock-rating-data-source` so the production bundle
 * can depend on the error identity without pulling the mock tag list
 * into shipped code.
 */

export class RatingSubmitError extends Error {
  constructor(message = 'فشل إرسال التقييم. حاول مجددًا') {
    super(message);
    this.name = 'RatingSubmitError';
  }
}
