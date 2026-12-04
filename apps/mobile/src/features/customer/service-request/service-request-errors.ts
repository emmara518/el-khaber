/**
 * Service-request error types shared by the real and mock adapters.
 *
 * Lives apart from `mock-service-request-data-source` so the production
 * bundle can depend on the error identity without pulling the mock form
 * seeds and submission fixtures into shipped code.
 */

export class ServiceRequestSubmissionError extends Error {
  constructor(message = 'فشل إرسال الطلب. تحقق من الاتصال وحاول مجددًا') {
    super(message);
    this.name = 'ServiceRequestSubmissionError';
  }
}
