/**
 * OpenAPI component schemas for the canonical contract (Task 10C).
 *
 * These mirror `@khabir/shared-types` — the shared contract package —
 * and docs/07_API.md §3–§5, §19, §21. They are the transitional source
 * for `components.schemas` until domain DTOs arrive via codegen
 * (ADR-0003). Endpoint paths are NEVER defined here; they are
 * discovered from the actual NestJS controllers.
 */

type JsonObject = Record<string, unknown>;

const REF = (name: string): JsonObject => ({ $ref: `#/components/schemas/${name}` });

export const CONTRACT_SCHEMAS: Record<string, JsonObject> = {
  Role: { type: 'string', enum: ['customer', 'technician', 'merchant'] },
  UserStatus: { type: 'string', enum: ['active', 'suspended', 'pending', 'deleted'] },
  ErrorCode: {
    type: 'string',
    enum: [
      'AUTH_REQUIRED',
      'AUTH_INVALID',
      'FORBIDDEN',
      'NOT_FOUND',
      'VALIDATION_ERROR',
      'CONFLICT',
      'RATE_LIMITED',
      'SUBSCRIPTION_REQUIRED',
      'ENTITLEMENT_REQUIRED',
      'INVALID_STATE_TRANSITION',
      'UPLOAD_REJECTED',
      'SERVICE_UNAVAILABLE',
      'INTERNAL_ERROR',
    ],
  },
  ApiMeta: {
    type: 'object',
    description:
      'List metadata (docs/07_API.md §19). The server normalizes page/limit ' +
      '(max server-enforced limit: 100) and computes total/totalPages/hasNext. ' +
      'Clients must never derive totals themselves.',
    properties: {
      page: { type: 'integer', minimum: 1 },
      limit: { type: 'integer', minimum: 1, maximum: 100 },
      total: { type: 'integer', minimum: 0 },
      totalPages: { type: 'integer', minimum: 0 },
      hasNext: { type: 'boolean' },
    },
    additionalProperties: true,
  },
  ErrorResponse: {
    type: 'object',
    description: 'Canonical error envelope (docs/07_API.md §3).',
    properties: {
      error: {
        type: 'object',
        properties: {
          code: REF('ErrorCode'),
          message: { type: 'string' },
          fields: {
            type: 'object',
            description: 'Field-level validation details when applicable.',
            additionalProperties: { type: 'string' },
          },
          // Correlation ID: also sent as the X-Request-Id response
          // header by ApiExceptionFilter (V2-05 observability).
          requestId: { type: 'string' },
        },
        required: ['code', 'message'],
      },
    },
    required: ['error'],
  },
  AuthUserDto: {
    type: 'object',
    description: 'Public user record. Never includes credentials.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      role: REF('Role'),
      status: REF('UserStatus'),
      phone: { type: 'string', nullable: true },
      email: { type: 'string', nullable: true },
      phoneVerified: { type: 'boolean' },
      emailVerified: { type: 'boolean' },
      // Email-change state (docs/07_API.md §5): `email` is the CURRENT
      // verified address; `pendingEmail` is the address awaiting the
      // one-time verification link (null when no change is pending).
      // Password recovery is refused while a change is pending.
      emailChangePending: { type: 'boolean' },
      pendingEmail: { type: 'string', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      // WP-01 (D6): role-appropriate profile image — the server-issued
      // public URL (customer avatar, technician avatar, merchant logo),
      // or null when absent. Never a storage key.
      avatarUrl: { type: 'string', nullable: true },
    },
    required: [
      'id',
      'role',
      'status',
      'phone',
      'email',
      'phoneVerified',
      'emailVerified',
      'emailChangePending',
      'pendingEmail',
      'createdAt',
      'avatarUrl',
    ],
    additionalProperties: false,
  },
  MeDto: { description: 'Authenticated user profile (see AuthUserDto).', ...REF('AuthUserDto') },
  AuthSessionDto: {
    type: 'object',
    description:
      'Authentication session. The refresh token is returned exactly once per issuance/rotation.',
    properties: {
      accessToken: { type: 'string' },
      refreshToken: { type: 'string' },
      expiresIn: { type: 'integer', description: 'Access token TTL in seconds.' },
      user: REF('AuthUserDto'),
    },
    required: ['accessToken', 'refreshToken', 'expiresIn', 'user'],
    additionalProperties: false,
  },
  AdminBrowserUserDto: {
    type: 'object',
    description:
      'Admin identity returned by the separate admin session authority; role is an admin role, not an end-user role.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      email: { type: 'string', format: 'email' },
      role: { type: 'string' },
      status: { type: 'string' },
    },
    required: ['id', 'email', 'role', 'status'],
    additionalProperties: true,
  },
  AdminMfaChallengeDto: {
    type: 'object',
    description:
      'Password login succeeded but a second factor is required. No session is issued until the challenge is verified.',
    properties: {
      mfaRequired: { type: 'boolean' },
      challengeToken: { type: 'string' },
      expiresIn: { type: 'integer', description: 'Challenge TTL in seconds.' },
    },
    required: ['mfaRequired', 'challengeToken', 'expiresIn'],
    additionalProperties: false,
  },  AdminBrowserSessionDto: {
    type: 'object',
    description:
      'Admin browser-session response. The refresh token is delivered only as an HttpOnly cookie; the CSRF nonce is a non-credential double-submit value.',
    properties: {
      accessToken: { type: 'string' },
      csrfToken: { type: 'string' },
      expiresIn: { type: 'integer', description: 'Access token TTL in seconds.' },
      user: REF('AdminBrowserUserDto'),
    },
    required: ['accessToken', 'csrfToken', 'expiresIn', 'user'],
    additionalProperties: false,
  },
  UpdateMeDto: {
    type: 'object',
    description:
      'PATCH /me payload (docs/07_API.md §5). Only shared contact fields are ' +
      "writable. Changing a contact channel resets that channel's verification flag " +
      'and requires `current_password`.',
    properties: {
      phone: { type: 'string', pattern: '^\\+?[0-9]{7,15}$' },
      email: { type: 'string', format: 'email' },
      current_password: {
        type: 'string',
        minLength: 1,
        maxLength: 128,
        writeOnly: true,
        description:
          'Required when `phone` or `email` changes (400 when omitted, 401 when ' +
          'the password is wrong).',
      },
    },
    additionalProperties: false,
  },
  ChangePasswordDto: {
    type: 'object',
    description:
      'POST /auth/change-password payload (docs/07_API.md §4). The service ' +
      'verifies `current_password` and rejects a `new_password` equal to it. ' +
      'Success returns 204 and revokes every existing session.',
    properties: {
      current_password: { type: 'string', minLength: 1, maxLength: 128, writeOnly: true },
      new_password: { type: 'string', minLength: 10, maxLength: 128, writeOnly: true },
    },
    required: ['current_password', 'new_password'],
    additionalProperties: false,
  },
  AvatarUploadDto: {
    type: 'object',
    description:
      'WP-01: profile-image upload result (POST /me/avatar, POST ' +
      '/technician/profile/avatar). `avatarUrl` is the server-issued ' +
      "stable public URL persisted on the caller's profile — never a " +
      'storage key or client-supplied link.',
    properties: {
      avatarUrl: { type: 'string', minLength: 1, maxLength: 512 },
    },
    required: ['avatarUrl'],
    additionalProperties: false,
  },
  MerchantLogoUploadDto: {
    type: 'object',
    description:
      'WP-01: store-logo upload result (POST /merchant/profile/logo). ' +
      '`logoUrl` is the server-issued stable public URL persisted on ' +
      "the caller's merchant profile — never a storage key or " +
      'client-supplied link.',
    properties: {
      logoUrl: { type: 'string', minLength: 1, maxLength: 512 },
    },
    required: ['logoUrl'],
    additionalProperties: false,
  },
  AcceptedDto: {
    type: 'object',
    description: 'Opaque acceptance marker. Reveals nothing about account existence.',
    properties: { accepted: { type: 'boolean' } },
    required: ['accepted'],
    additionalProperties: false,
  },
  VerifiedEmailDto: {
    type: 'object',
    description:
      'POST /auth/verify-email result (docs/07_API.md §5). The pending email ' +
      'change was consumed and is now the verified account address.',
    properties: { verified: { type: 'boolean' } },
    required: ['verified'],
    additionalProperties: false,
  },
  HealthDto: {
    type: 'object',
    description: 'Liveness payload (process-level only, no dependency checks).',
    properties: {
      status: { type: 'string', enum: ['ok'] },
      service: { type: 'string', enum: ['api'] },
    },
    required: ['status', 'service'],
    additionalProperties: false,
  },
  ReadyDto: {
    type: 'object',
    description: 'Readiness payload with per-dependency check results.',
    properties: {
      status: { type: 'string', enum: ['ready'] },
      checks: {
        type: 'object',
        properties: { database: { type: 'string', enum: ['ok'] } },
        required: ['database'],
        additionalProperties: false,
      },
    },
    required: ['status', 'checks'],
    additionalProperties: false,
  },

  // ---------------------------------------------------------------------------
  // Catalog / content domain (Task 10E). Source: docs/07_API.md §6, §8.
  // ---------------------------------------------------------------------------

  ApplianceCategoryDto: {
    type: 'object',
    description: 'Active appliance category (customer-facing reference data).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      nameAr: { type: 'string' },
      slug: { type: 'string' },
      iconUrl: { type: 'string', nullable: true },
      imageUrl: { type: 'string', nullable: true },
      sortOrder: { type: 'integer' },
    },
    required: ['id', 'nameAr', 'slug', 'iconUrl', 'imageUrl', 'sortOrder'],
    additionalProperties: false,
  },
  LocationDto: {
    type: 'object',
    description:
      'User-owned location (docs/07_API.md §8, docs/06_DATABASE.md §6). ' +
      'Coordinates are optional (label/address-only locations are valid).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      label: { type: 'string', nullable: true },
      addressText: { type: 'string', nullable: true },
      city: { type: 'string', nullable: true },
      region: { type: 'string', nullable: true },
      country: { type: 'string', nullable: true },
      latitude: { type: 'number', nullable: true },
      longitude: { type: 'number', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    required: [
      'id',
      'label',
      'addressText',
      'city',
      'region',
      'country',
      'latitude',
      'longitude',
      'createdAt',
      'updatedAt',
    ],
    additionalProperties: false,
  },

  // ---------------------------------------------------------------------------
  // Customer profile (account/profile slice). Source: docs/07_API.md §6.
  // Display identity + preferred location; contact channels and verification
  // flags come from the shared account (AuthUserDto) and are read-only here.
  // ---------------------------------------------------------------------------

  CustomerProfileDto: {
    type: 'object',
    description:
      'GET/PATCH /customer/profile read model (docs/07_API.md §6). Display ' +
      'identity, preferred location, and the shared account contact/verification ' +
      'state. `displayName`/`initials` are server-derived and null when no name ' +
      'is set. The avatar is the server-issued public URL, never a storage key.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      firstName: { type: 'string', nullable: true },
      lastName: { type: 'string', nullable: true },
      displayName: { type: 'string', nullable: true },
      initials: { type: 'string', nullable: true },
      avatarUrl: { type: 'string', nullable: true },
      preferredLocationId: { type: 'string', format: 'uuid', nullable: true },
      phone: { type: 'string', nullable: true },
      email: { type: 'string', nullable: true },
      phoneVerified: { type: 'boolean' },
      emailVerified: { type: 'boolean' },
      emailChangePending: { type: 'boolean' },
      createdAt: { type: 'string', format: 'date-time' },
    },
    required: [
      'id',
      'firstName',
      'lastName',
      'displayName',
      'initials',
      'avatarUrl',
      'preferredLocationId',
      'phone',
      'email',
      'phoneVerified',
      'emailVerified',
      'emailChangePending',
      'createdAt',
    ],
    additionalProperties: false,
  },
  UpdateCustomerProfileDto: {
    type: 'object',
    description:
      'PATCH /customer/profile payload (docs/07_API.md §6). At least one field ' +
      'is required; absent fields are unchanged. `first_name`/`last_name` accept ' +
      'null (or an empty string) to clear and are trimmed, max 128. ' +
      '`preferred_location_id` accepts null to clear and must reference a location ' +
      'owned by the caller. Contact channels and verification flags are NOT writable.',
    properties: {
      first_name: { type: 'string', maxLength: 128, nullable: true },
      last_name: { type: 'string', maxLength: 128, nullable: true },
      preferred_location_id: { type: 'string', format: 'uuid', nullable: true },
    },
    additionalProperties: false,
  },
  FaultSummaryDto: {
    type: 'object',
    description: 'Published fault-guide list item (summary fields only).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      applianceCategoryId: { type: 'string', format: 'uuid' },
      nameAr: { type: 'string' },
      slug: { type: 'string' },
      severityLevel: { type: 'string', nullable: true },
      summaryAr: { type: 'string' },
      sortOrder: { type: 'integer' },
    },
    required: [
      'id',
      'applianceCategoryId',
      'nameAr',
      'slug',
      'severityLevel',
      'summaryAr',
      'sortOrder',
    ],
    additionalProperties: false,
  },
  FaultDto: {
    type: 'object',
    description:
      'Published fault-guide content. Guidance is advisory ("قد يكون...") — ' +
      'never diagnostic certainty; safety notes and technician escalation ' +
      'are part of the content contract.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      applianceCategoryId: { type: 'string', format: 'uuid' },
      nameAr: { type: 'string' },
      slug: { type: 'string' },
      severityLevel: { type: 'string', nullable: true },
      summaryAr: { type: 'string' },
      guidanceAr: { type: 'string' },
      safetyNoteAr: { type: 'string', nullable: true },
      whenToCallTechnicianAr: { type: 'string', nullable: true },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    required: [
      'id',
      'applianceCategoryId',
      'nameAr',
      'slug',
      'severityLevel',
      'summaryAr',
      'guidanceAr',
      'safetyNoteAr',
      'whenToCallTechnicianAr',
      'updatedAt',
    ],
    additionalProperties: false,
  },
  ServiceDto: {
    type: 'object',
    description: 'Active service/specialty catalog entry.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      applianceCategoryId: { type: 'string', format: 'uuid' },
      nameAr: { type: 'string' },
      slug: { type: 'string' },
      descriptionAr: { type: 'string', nullable: true },
    },
    required: ['id', 'applianceCategoryId', 'nameAr', 'slug', 'descriptionAr'],
    additionalProperties: false,
  },
  TechnicianServiceDto: {
    type: 'object',
    description: 'A service/specialty offered by a technician (active only).',
    properties: { service: REF('ServiceDto') },
    required: ['service'],
    additionalProperties: false,
  },
  TechnicianPublicDto: {
    type: 'object',
    description:
      'Public technician profile for discovery/detail. Only verified ' +
      'technicians are publicly visible. Excludes authentication data, ' +
      'private contact data, and internal moderation state.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      displayName: { type: 'string', nullable: true },
      bio: { type: 'string', nullable: true },
      avatarUrl: { type: 'string', nullable: true },
      verificationStatus: REF('VerificationStatus'),
      availabilityStatus: REF('TechnicianAvailabilityStatus'),
      experienceYears: { type: 'integer' },
      completedServicesCount: { type: 'integer' },
      ratingAverage: { type: 'number', nullable: true },
      ratingCount: { type: 'integer' },
      services: { type: 'array', items: REF('TechnicianServiceDto') },
      // WP-Discovery: public service-area labels (no coordinates).
      areasAr: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'id',
      'displayName',
      'bio',
      'avatarUrl',
      'verificationStatus',
      'availabilityStatus',
      'experienceYears',
      'completedServicesCount',
      'ratingAverage',
      'ratingCount',
      'services',
      'areasAr',
    ],
    additionalProperties: false,
  },
  VerificationStatus: {
    type: 'string',
    enum: ['pending', 'verified', 'rejected', 'suspended'],
  },
  TechnicianAvailabilityStatus: {
    type: 'string',
    enum: ['available', 'busy', 'unavailable'],
  },

  // ---------------------------------------------------------------------------
  // Service requests (Task 10F). Source: docs/07_API.md §7, §22.
  // ---------------------------------------------------------------------------

  ServiceRequestStatus: {
    type: 'string',
    enum: ['pending', 'accepted', 'on_the_way', 'in_progress', 'completed', 'cancelled', 'rejected'],
  },
  CreateServiceRequestDto: {
    type: 'object',
    description:
      'Customer request creation payload (docs/07_API.md §7). problem_title is ' +
      'OPTIONAL (Task 10B CTO decision 2) and supports the "other problem" case ' +
      'without inventing diagnostic conclusions. The request is created with ' +
      'status=pending, targeted at the chosen verified technician. ' +
      'scheduled_at is an OPTIONAL PREFERRED visit time (future, up to 14 days ' +
      'ahead): there is no availability engine and no booking is created — the ' +
      'technician confirms the visit by phone.',
    properties: {
      technician_id: { type: 'string', format: 'uuid' },
      appliance_category_id: { type: 'string', format: 'uuid' },
      service_id: { type: 'string', format: 'uuid' },
      fault_id: { type: 'string', format: 'uuid' },
      problem_title: { type: 'string', maxLength: 255 },
      problem_description: { type: 'string', minLength: 1, maxLength: 5000 },
      location_id: { type: 'string', format: 'uuid' },
      scheduled_at: {
        type: 'string',
        format: 'date-time',
        description:
          'Optional preferred visit time (not a confirmed booking). Must be in ' +
          'the future and at most 14 days ahead.',
      },
    },
    required: ['technician_id', 'appliance_category_id', 'problem_description', 'location_id'],
    additionalProperties: false,
  },
  ServiceRequestSummaryDto: {
    type: 'object',
    description:
      'Role-scoped service-request list item. Includes the job-location summary ' +
      '(label/addressText/city) so list views need no per-row detail fetch. The ' +
      'list is role-scoped, so the location is only returned to the request owner ' +
      'and the targeted/assigned technician.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      status: REF('ServiceRequestStatus'),
      problemTitle: { type: 'string', nullable: true },
      problemDescription: { type: 'string' },
      applianceCategoryId: { type: 'string', format: 'uuid' },
      serviceId: { type: 'string', format: 'uuid', nullable: true },
      faultId: { type: 'string', format: 'uuid', nullable: true },
      technicianId: { type: 'string', format: 'uuid', nullable: true },
      scheduledAt: { type: 'string', format: 'date-time', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
      location: {
        type: 'object',
        properties: {
          label: { type: 'string', nullable: true },
          addressText: { type: 'string', nullable: true },
          city: { type: 'string', nullable: true },
        },
        required: ['label', 'addressText', 'city'],
        additionalProperties: false,
      },
    },
    required: [
      'id',
      'status',
      'problemTitle',
      'problemDescription',
      'applianceCategoryId',
      'serviceId',
      'faultId',
      'technicianId',
      'scheduledAt',
      'createdAt',
      'updatedAt',
      'location',
    ],
    additionalProperties: false,
  },
  ServiceRequestStatusHistoryDto: {
    type: 'object',
    description: 'Append-only status transition record (docs/07_API.md §13).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      fromStatus: { ...REF('ServiceRequestStatus'), nullable: true },
      toStatus: REF('ServiceRequestStatus'),
      changedByUserId: { type: 'string', format: 'uuid', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
    },
    required: ['id', 'fromStatus', 'toStatus', 'changedByUserId', 'createdAt'],
    additionalProperties: false,
  },
  ServiceRequestDto: {
    type: 'object',
    description:
      'Role-scoped request detail. The request location (job information) is ' +
      'included for the customer owner and the targeted/assigned technician. ' +
      'Status history is bounded and append-only.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      status: REF('ServiceRequestStatus'),
      problemTitle: { type: 'string', nullable: true },
      problemDescription: { type: 'string' },
      applianceCategoryId: { type: 'string', format: 'uuid' },
      serviceId: { type: 'string', format: 'uuid', nullable: true },
      faultId: { type: 'string', format: 'uuid', nullable: true },
      technicianId: { type: 'string', format: 'uuid', nullable: true },
      location: {
        type: 'object',
        properties: {
          label: { type: 'string', nullable: true },
          addressText: { type: 'string', nullable: true },
          city: { type: 'string', nullable: true },
          region: { type: 'string', nullable: true },
          latitude: { type: 'number', nullable: true },
          longitude: { type: 'number', nullable: true },
        },
        required: ['label', 'addressText', 'city', 'region', 'latitude', 'longitude'],
        additionalProperties: false,
      },
      scheduledAt: { type: 'string', format: 'date-time', nullable: true },
      acceptedAt: { type: 'string', format: 'date-time', nullable: true },
      startedAt: { type: 'string', format: 'date-time', nullable: true },
      completedAt: { type: 'string', format: 'date-time', nullable: true },
      cancelledAt: { type: 'string', format: 'date-time', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
      history: { type: 'array', items: REF('ServiceRequestStatusHistoryDto') },
    },
    required: [
      'id',
      'status',
      'problemTitle',
      'problemDescription',
      'applianceCategoryId',
      'serviceId',
      'faultId',
      'technicianId',
      'location',
      'scheduledAt',
      'acceptedAt',
      'startedAt',
      'completedAt',
      'cancelledAt',
      'createdAt',
      'updatedAt',
      'history',
    ],
    additionalProperties: false,
  },

  SendMessageDto: {
    type: 'object',
    description:
      'POST /conversations/:id/messages payload. Text content only � ' +
      'attachment types require storage infrastructure (later task). The ' +
      'sender is derived from the verified JWT, never from the payload.',
    properties: {
      body: { type: 'string', minLength: 1, maxLength: 2000 },
    },
    required: ['body'],
    additionalProperties: false,
  },
  ConversationDto: {
    type: 'object',
    description:
      'A conversation scoped to EITHER a service request (customer ↔ technician) ' +
      'OR a product (initiator ↔ merchant). Exactly one of serviceRequestId / ' +
      'productId is set; requestStatus is present only for service-request ' +
      'conversations.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      serviceRequestId: { type: 'string', format: 'uuid', nullable: true },
      productId: { type: 'string', format: 'uuid', nullable: true },
      requestStatus: { ...REF('ServiceRequestStatus'), nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
    },
    required: ['id', 'serviceRequestId', 'productId', 'requestStatus', 'createdAt'],
    additionalProperties: false,
  },
  ConversationSummaryDto: {
    type: 'object',
    description:
      'A conversation the caller participates in (unified inbox). ' +
      'peerNameAr is the other party (real display/business name where ' +
      'available, generic role label otherwise — never invented); ' +
      'peerAvatarUrl is their public profile image (null when absent). ' +
      'lastMessageAr/lastMessageAt are the real latest message (null when ' +
      'none); unreadCount counts messages not sent by the caller and ' +
      'not yet read; contextTitleAr is the order title or product name.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      peerNameAr: { type: 'string' },
      peerAvatarUrl: { type: 'string', nullable: true },
      lastMessageAr: { type: 'string', nullable: true },
      lastMessageAt: { type: 'string', format: 'date-time', nullable: true },
      unreadCount: { type: 'integer' },
      productId: { type: 'string', format: 'uuid', nullable: true },
      serviceRequestId: { type: 'string', format: 'uuid', nullable: true },
      contextTitleAr: { type: 'string', nullable: true },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    required: [
      'id',
      'peerNameAr',
      'peerAvatarUrl',
      'lastMessageAr',
      'lastMessageAt',
      'unreadCount',
      'productId',
      'serviceRequestId',
      'contextTitleAr',
      'updatedAt',
    ],
    additionalProperties: false,
  },
  MessageDto: {
    type: 'object',
    description:
      'Chat message. Ordered newest-first for pagination; the client adapter ' +
      'may reverse for display. readAt exists in the model but no mark-read ' +
      'route is documented (deferred).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      conversationId: { type: 'string', format: 'uuid' },
      senderUserId: { type: 'string', format: 'uuid' },
      messageType: { type: 'string', enum: ['text'] },
      body: { type: 'string' },
      createdAt: { type: 'string', format: 'date-time' },
    },
    required: ['id', 'conversationId', 'senderUserId', 'messageType', 'body', 'createdAt'],
    additionalProperties: false,
  },
  CreateReviewDto: {
    type: 'object',
    description:
      'POST /service-requests/:id/review payload. Eligibility is documented: ' +
      'the request owner, after completion, one review per request. Tags must ' +
      'reference seeded/documented review tags. problem_resolved is the ' +
      'mandatory "Problem solved? Yes/No" step (docs/03 §14).',
    properties: {
      rating: { type: 'integer', minimum: 1, maximum: 5 },
      problem_resolved: { type: 'boolean' },
      comment: { type: 'string', maxLength: 2000 },
      tag_ids: { type: 'array', items: { type: 'string', format: 'uuid' }, maxItems: 10 },
    },
    required: ['rating', 'problem_resolved'],
    additionalProperties: false,
  },
  ReviewSummaryDto: {
    type: 'object',
    description:
      'Public review for technician discovery. Only documented public fields: ' +
      'no customer identifiers, no moderation state.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      rating: { type: 'integer', minimum: 1, maximum: 5 },
      problemResolved: { type: 'boolean', nullable: true },
      comment: { type: 'string', nullable: true },
      tags: { type: 'array', items: { type: 'string' } },
      createdAt: { type: 'string', format: 'date-time' },
    },
    required: ['id', 'rating', 'problemResolved', 'comment', 'tags', 'createdAt'],
    additionalProperties: false,
  },
  ReviewTagDto: {
    type: 'object',
    description:
      'Canonical review tag (docs/06 §14). The UUID is the canonical identifier; ' +
      'labels are configured product data, never hardcoded in clients.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      labelAr: { type: 'string' },
    },
    required: ['id', 'labelAr'],
    additionalProperties: false,
  },
  NotificationDto: {
    type: 'object',
    description:
      'A persisted notification for the authenticated recipient. 	type is an ' +
      'open string until product trigger types are ratified; no delivery ' +
      'provider exists (persistence + read APIs only).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      type: { type: 'string' },
      titleAr: { type: 'string' },
      bodyAr: { type: 'string' },
      dataJson: { type: 'object', nullable: true, additionalProperties: true },
      readAt: { type: 'string', format: 'date-time', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
    },
    required: ['id', 'type', 'titleAr', 'bodyAr', 'dataJson', 'readAt', 'createdAt'],
    additionalProperties: false,
  },
  NotificationPreferencesDto: {
    type: 'object',
    description:
      'Own notification delivery preferences (WP-Notifications). Only the two ' +
      'USER-TOGGLABLE families exist as keys: requestStatus (maintenance ' +
      'request updates) and subscription (subscription + payment-review ' +
      'updates). Verification decisions + admin operational messages are ' +
      'MANDATORY and have no key. Absent row ≡ all true.',
    properties: {
      requestStatus: { type: 'boolean' },
      subscription: { type: 'boolean' },
    },
    required: ['requestStatus', 'subscription'],
    additionalProperties: false,
  },
  UnreadCountDto: {
    type: 'object',
    description: 'Server-authoritative unread notification count for the badge.',
    properties: { unread: { type: 'integer' } },
    required: ['unread'],
    additionalProperties: false,
  },

  // ---------------------------------------------------------------------------
  // Subscriptions + manual payments + admin grants (Task 10I).
  // Sources: docs/07 §14–§15, docs/08, CTO contract §1.
  // ---------------------------------------------------------------------------

  SubscriptionPlanDto: {
    type: 'object',
    description: 'Active subscription plan (role-aware, docs/08 §3).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      role: { type: 'string', enum: ['customer', 'technician', 'merchant'] },
      code: { type: 'string' },
      nameAr: { type: 'string' },
      nameEn: { type: 'string', nullable: true },
      billingInterval: { type: 'string' },
      price: { type: 'number' },
      currency: { type: 'string' },
      isActive: { type: 'boolean' },
      sortOrder: { type: 'integer' },
    },
    required: [
      'id',
      'role',
      'code',
      'nameAr',
      'nameEn',
      'billingInterval',
      'price',
      'currency',
      'isActive',
      'sortOrder',
    ],
    additionalProperties: false,
  },
  CreatePaymentSubmissionDto: {
    type: 'object',
    description:
      'POST /subscriptions payload: manual payment submission (Task 10I). ' +
      'MVP methods: instapay | vodafone_cash. The submission stays PENDING ' +
      'until ADMIN approval; user input is never authoritative. ' +
      'proof_storage_key is a typed reference reserved for the future media task.',
    properties: {
      plan_id: { type: 'string', format: 'uuid' },
      method: { type: 'string', enum: ['instapay', 'vodafone_cash'] },
      transfer_reference: { type: 'string', minLength: 4, maxLength: 100 },
      proof_storage_key: { type: 'string', minLength: 4, maxLength: 512 },
    },
    required: ['plan_id', 'method', 'transfer_reference'],
    additionalProperties: false,
  },
  PaymentSubmissionDto: {
    type: 'object',
    description: 'Manual payment submission (pending → approved | rejected by ADMIN only).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      userId: { type: 'string', format: 'uuid' },
      planId: { type: 'string', format: 'uuid' },
      amount: { type: 'number', format: 'double' },
      currency: { type: 'string' },
      subscriptionId: { type: 'string', format: 'uuid', nullable: true },
      method: { type: 'string', enum: ['instapay', 'vodafone_cash'] },
      transferReference: { type: 'string' },
      proofStorageKey: { type: 'string', nullable: true },
      status: { type: 'string', enum: ['pending', 'approved', 'rejected'] },
      reviewedAt: { type: 'string', format: 'date-time', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    required: [
      'id',
      'userId',
      'planId',
      'amount',
      'currency',
      'subscriptionId',
      'method',
      'transferReference',
      'proofStorageKey',
      'status',
      'reviewedAt',
      'createdAt',
      'updatedAt',
    ],
    additionalProperties: false,
  },
  PaymentMethodConfigDto: {
    type: 'object',
    description: 'Admin-managed manual payment destination (method + account + display name).',
    properties: {
      method: { type: 'string', enum: ['instapay', 'vodafone_cash'] },
      accountIdentifier: { type: 'string' },
      displayName: { type: 'string' },
      isEnabled: { type: 'boolean' },
    },
    required: ['method', 'accountIdentifier', 'displayName', 'isEnabled'],
    additionalProperties: false,
  },
  CurrentSubscriptionDto: {
    type: 'object',
    description: 'The principal current subscription with its plan (null when none).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      status: {
        type: 'string',
        enum: ['active', 'pending', 'trialing', 'past_due', 'cancelled', 'expired'],
      },
      startedAt: { type: 'string', format: 'date-time' },
      currentPeriodStart: { type: 'string', format: 'date-time' },
      currentPeriodEnd: { type: 'string', format: 'date-time' },
      renewalEnabled: { type: 'boolean' },
      cancelledAt: { type: 'string', format: 'date-time', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      plan: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          code: { type: 'string' },
          nameAr: { type: 'string' },
          nameEn: { type: 'string', nullable: true },
          role: { type: 'string', enum: ['customer', 'technician', 'merchant'] },
          price: { type: 'number' },
          currency: { type: 'string' },
          billingInterval: { type: 'string' },
          isActive: { type: 'boolean' },
        },
        required: [
          'id',
          'code',
          'nameAr',
          'nameEn',
          'role',
          'price',
          'currency',
          'billingInterval',
          'isActive',
        ],
        additionalProperties: false,
      },
    },
    required: [
      'id',
      'status',
      'startedAt',
      'currentPeriodStart',
      'currentPeriodEnd',
      'renewalEnabled',
      'cancelledAt',
      'createdAt',
      'plan',
    ],
    additionalProperties: false,
  },
  MeSubscriptionDto: {
    type: 'object',
    description: 'GET /me/subscription: current subscription + effective entitlement codes.',
    properties: {
      subscription: { ...REF('CurrentSubscriptionDto'), nullable: true },
      entitlements: { type: 'array', items: { type: 'string' } },
    },
    required: ['subscription', 'entitlements'],
    additionalProperties: false,
  },
  MeEntitlementsDto: {
    type: 'object',
    description: 'GET /me/entitlements (docs/07 §15): effective entitlement codes.',
    properties: { entitlements: { type: 'array', items: { type: 'string' } } },
    required: ['entitlements'],
    additionalProperties: false,
  },
  PaymentReviewResultDto: {
    type: 'object',
    description: 'Admin approval/rejection result payload.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      status: { type: 'string', enum: ['approved', 'rejected'] },
      subscriptionId: { type: 'string', format: 'uuid', nullable: true },
    },
    required: ['id', 'status'],
    additionalProperties: false,
  },
  // Admin read models are `Record<string, unknown>` at runtime; modeled as
  // open objects so the generated document has no dangling $refs.
  AdminMetricsDto: {
    type: 'object',
    description: 'Admin metrics read model.',
    additionalProperties: true,
  },
  AdminUserDto: {
    type: 'object',
    description: 'Admin user list item read model.',
    additionalProperties: true,
  },
  AdminUserDetailDto: {
    type: 'object',
    description: 'Admin user detail read model.',
    additionalProperties: true,
  },
  AdminTechnicianDto: {
    type: 'object',
    description: 'Admin technician list item read model.',
    additionalProperties: true,
  },
  AdminMerchantDto: {
    type: 'object',
    description: 'Admin merchant list item read model.',
    additionalProperties: true,
  },
  AdminServiceRequestDto: {
    type: 'object',
    description: 'Admin service-request list item read model.',
    additionalProperties: true,
  },
  AdminStatusOverrideResultDto: {
    type: 'object',
    description: 'Admin service-request status override result.',
    additionalProperties: true,
  },
  AdminAssignResultDto: {
    type: 'object',
    description: 'Admin technician assignment result (WP-Admin-03).',
    additionalProperties: true,
  },
  AdminVerificationResultDto: {
    type: 'object',
    description: 'Admin verification decision result.',
    additionalProperties: true,
  },
  AdminReviewDto: {
    type: 'object',
    description: 'Admin review list item read model.',
    additionalProperties: true,
  },
  AdminReviewRemoveResultDto: {
    type: 'object',
    description: 'Admin review removal result.',
    additionalProperties: true,
  },
  AuditLogDto: {
    type: 'object',
    description: 'Audit log entry read model.',
    additionalProperties: true,
  },
  ReadAllResultDto: {
    type: 'object',
    description: 'Result of marking all own notifications read.',
    properties: { updated: { type: 'integer' } },
    required: ['updated'],
    additionalProperties: false,
  },
  ProofUploadUrlDto: {
    type: 'object',
    description: 'Presigned PUT grant for a server-generated proof storage key.',
    properties: {
      submissionId: { type: 'string', format: 'uuid' },
      storageKey: { type: 'string' },
      uploadUrl: { type: 'string' },
      requiredHeaders: { type: 'object', additionalProperties: { type: 'string' } },
      mimeType: { type: 'string' },
      maxBytes: { type: 'integer' },
      expiresInSeconds: { type: 'integer' },
    },
    required: [
      'submissionId',
      'storageKey',
      'uploadUrl',
      'mimeType',
      'maxBytes',
      'expiresInSeconds',
    ],
    additionalProperties: false,
  },
  ProofDownloadUrlDto: {
    type: 'object',
    description: 'Admin presigned download grant for a submission proof.',
    properties: {
      submissionId: { type: 'string', format: 'uuid' },
      storageKey: { type: 'string' },
      downloadUrl: { type: 'string' },
      expiresInSeconds: { type: 'integer' },
    },
    required: ['submissionId', 'storageKey', 'downloadUrl', 'expiresInSeconds'],
    additionalProperties: false,
  },
  ServiceRequestMediaUploadUrlDto: {
    type: 'object',
    description:
      'Presigned PUT grant for a server-generated service-request media key. ' +
      'The key lives under `request-media/{userId}/{requestId}/` and is never ' +
      'chosen by the client (Track B2).',
    properties: {
      requestId: { type: 'string', format: 'uuid' },
      storageKey: { type: 'string' },
      uploadUrl: { type: 'string' },
      requiredHeaders: { type: 'object', additionalProperties: { type: 'string' } },
      mimeType: { type: 'string' },
      maxBytes: { type: 'integer' },
      expiresInSeconds: { type: 'integer' },
    },
    required: [
      'requestId',
      'storageKey',
      'uploadUrl',
      'mimeType',
      'maxBytes',
      'expiresInSeconds',
    ],
    additionalProperties: false,
  },
  ServiceRequestMediaDto: {
    type: 'object',
    description:
      'Attached photo metadata for a service request. Binaries live in private ' +
      'object storage; storage keys are never exposed to clients.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      mimeType: { type: 'string' },
      fileSize: { type: 'integer' },
      createdAt: { type: 'string', format: 'date-time' },
    },
    required: ['id', 'mimeType', 'fileSize', 'createdAt'],
    additionalProperties: false,
  },
  ServiceRequestMediaUrlDto: {
    type: 'object',
    description: 'Short-lived presigned download grant for one request photo.',
    properties: {
      mediaId: { type: 'string', format: 'uuid' },
      downloadUrl: { type: 'string' },
      expiresInSeconds: { type: 'integer' },
    },
    required: ['mediaId', 'downloadUrl', 'expiresInSeconds'],
    additionalProperties: false,
  },
  PaymentApprovalResultDto: {
    description: 'Admin approval result (alias of PaymentReviewResultDto).',
    ...REF('PaymentReviewResultDto'),
  },
  PaymentRejectResultDto: {
    description: 'Admin rejection result (alias of PaymentReviewResultDto).',
    ...REF('PaymentReviewResultDto'),
  },
  AdminGrantResultDto: {
    type: 'object',
    description: 'Admin manual grant result (subscription or entitlement grant).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      userId: { type: 'string', format: 'uuid' },
      planId: { type: 'string', format: 'uuid', nullable: true },
      entitlementId: { type: 'string', format: 'uuid', nullable: true },
      code: { type: 'string', nullable: true },
      status: { type: 'string', nullable: true },
    },
    required: ['id', 'userId'],
    additionalProperties: false,
  },
  AdminNotificationResultDto: {
    type: 'object',
    description: 'Admin operational notification creation result.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      userId: { type: 'string', format: 'uuid' },
      type: { type: 'string' },
    },
    required: ['id', 'userId', 'type'],
    additionalProperties: false,
  },

  // ---------------------------------------------------------------------------
  // Technician self-service (Task 10J-R1). Source: docs/07_API.md §16.
  // ---------------------------------------------------------------------------
  TechnicianSelfProfileDto: {
    type: 'object',
    description:
      'Own technician profile. verificationStatus/ratings/counters are ' +
      'server-owned (admin is the verification authority); areas are ' +
      'label-based with OPTIONAL coordinates (label-only areas carry no geo ' +
      'and are excluded from radius filtering).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      displayName: { type: 'string', nullable: true },
      bio: { type: 'string', nullable: true },
      avatarUrl: { type: 'string', nullable: true },
      verificationStatus: REF('VerificationStatus'),
      experienceYears: { type: 'integer' },
      completedServicesCount: { type: 'integer' },
      ratingAverage: { type: 'number', nullable: true },
      ratingCount: { type: 'integer' },
      availabilityStatus: REF('TechnicianAvailabilityStatus'),
      services: { type: 'array', items: REF('TechnicianSelfServiceDto') },
      areas: { type: 'array', items: REF('TechnicianSelfAreaDto') },
    },
    required: [
      'id',
      'displayName',
      'bio',
      'avatarUrl',
      'verificationStatus',
      'experienceYears',
      'completedServicesCount',
      'ratingAverage',
      'ratingCount',
      'availabilityStatus',
      'services',
      'areas',
    ],
    additionalProperties: false,
  },
  TechnicianSelfServiceDto: {
    type: 'object',
    description: 'A catalog service attached by the technician.',
    properties: {
      serviceId: { type: 'string', format: 'uuid' },
      nameAr: { type: 'string' },
      slug: { type: 'string' },
      applianceCategoryId: { type: 'string', format: 'uuid' },
      priceFrom: { type: 'number', nullable: true },
    },
    required: ['serviceId', 'nameAr', 'slug', 'applianceCategoryId', 'priceFrom'],
    additionalProperties: false,
  },
  TechnicianSelfAreaDto: {
    type: 'object',
    description: 'Technician service area (label; coordinates optional).',
    properties: {
      labelAr: { type: 'string' },
      latitude: { type: 'number', nullable: true },
      longitude: { type: 'number', nullable: true },
    },
    required: ['labelAr', 'latitude', 'longitude'],
    additionalProperties: false,
  },
  TechnicianStatsDto: {
    type: 'object',
    description: 'Server-derived technician request counters + rating metrics.',
    properties: {
      pendingCount: { type: 'integer', minimum: 0 },
      onTheWayCount: { type: 'integer', minimum: 0 },
      inProgressCount: { type: 'integer', minimum: 0 },
      completedCount: { type: 'integer', minimum: 0 },
      completedServicesCount: { type: 'integer', minimum: 0 },
      ratingAverage: { type: 'number', nullable: true },
      ratingCount: { type: 'integer', minimum: 0 },
    },
    required: [
      'pendingCount',
      'onTheWayCount',
      'inProgressCount',
      'completedCount',
      'completedServicesCount',
      'ratingAverage',
      'ratingCount',
    ],
    additionalProperties: false,
  },
  UpdateTechnicianProfileDto: {
    type: 'object',
    description:
      'PATCH /technician/profile payload. Editable: display_name, bio, ' +
      'experience_years, availability_status (available | ' +
      'unavailable only — technician-controlled, WP-4), areas (label + ' +
      'optional coordinates). verificationStatus/ratings/counters are NEVER writable. ' +
      'WP-01: profile photos change exclusively through POST /technician/profile/avatar.',
    properties: {
      display_name: { type: 'string', minLength: 1, maxLength: 255 },
      bio: { type: 'string', maxLength: 2000 },
      experience_years: { type: 'integer', minimum: 0, maximum: 60 },
      availability_status: { type: 'string', enum: ['available', 'unavailable'] },
      areas: {
        type: 'array',
        maxItems: 10,
        items: {
          type: 'object',
          properties: {
            label_ar: { type: 'string', minLength: 1, maxLength: 128 },
            latitude: { type: 'number', minimum: -90, maximum: 90 },
            longitude: { type: 'number', minimum: -180, maximum: 180 },
          },
          required: ['label_ar'],
          additionalProperties: false,
        },
      },
    },
    additionalProperties: false,
  },
  CreateTechnicianServiceDto: {
    type: 'object',
    description: 'POST /technician/services payload (attach a catalog service).',
    properties: {
      service_id: { type: 'string', format: 'uuid' },
      price_from: { type: 'number', minimum: 0 },
    },
    required: ['service_id'],
    additionalProperties: false,
  },
  TechnicianSelfService: {
    type: 'object',
    description: 'GET /technician/services item.',
    properties: {
      serviceId: { type: 'string', format: 'uuid' },
      nameAr: { type: 'string' },
      slug: { type: 'string' },
      applianceCategoryId: { type: 'string', format: 'uuid' },
      priceFrom: { type: 'number', nullable: true },
      isActive: { type: 'boolean' },
    },
    required: ['serviceId', 'nameAr', 'slug', 'applianceCategoryId', 'priceFrom', 'isActive'],
    additionalProperties: false,
  },
  // ---------------------------------------------------------------------------
  // Merchant domain (Task 10G). Source: docs/07_API.md §17, docs/06 §21.
  // Verification status is read-only for merchants (admin is the authority).
  // ---------------------------------------------------------------------------

  MerchantProfileDto: {
    type: 'object',
    description:
      "The authenticated merchant's own profile. verificationStatus is " +
      'READ-ONLY (docs/09_ADMIN.md — admin is the verification authority). ' +
      'A missing profile returns 404 until the merchant PATCHes (onboarding).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      businessName: { type: 'string', nullable: true },
      bio: { type: 'string', nullable: true },
      logoUrl: { type: 'string', nullable: true },
      contactPhone: { type: 'string', nullable: true },
      locationId: { type: 'string', format: 'uuid', nullable: true },
      verificationStatus: REF('VerificationStatus'),
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    required: [
      'id',
      'businessName',
      'bio',
      'logoUrl',
      'contactPhone',
      'locationId',
      'verificationStatus',
      'createdAt',
      'updatedAt',
    ],
    additionalProperties: false,
  },
  UpdateMerchantProfileDto: {
    type: 'object',
    description:
      'PATCH /merchant/profile payload (onboarding persistence). Fields are ' +
      'optional; absent fields unchanged. verificationStatus is never writable. ' +
      '`bio` accepts null (or an empty string) to clear it. ' +
      'WP-01: store logos change exclusively through POST /merchant/profile/logo.',
    properties: {
      businessName: { type: 'string', minLength: 1, maxLength: 255 },
      bio: { type: 'string', maxLength: 2000, nullable: true },
      contactPhone: { type: 'string', pattern: '^\\+?[0-9]{7,15}$' },
      locationId: { type: 'string', format: 'uuid' },
    },
    additionalProperties: false,
  },
  MerchantProductDto: {
    type: 'object',
    description: 'A merchant-owned catalog product (status: active | suspended).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      merchantId: { type: 'string', format: 'uuid' },
      nameAr: { type: 'string' },
      slug: { type: 'string' },
      descriptionAr: { type: 'string', nullable: true },
      price: { type: 'number', nullable: true },
      stockQuantity: { type: 'integer', nullable: true },
      imageUrl: { type: 'string', nullable: true },
      status: { type: 'string', enum: ['active', 'suspended'] },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
    },
    required: [
      'id',
      'merchantId',
      'nameAr',
      'slug',
      'descriptionAr',
      'price',
      'stockQuantity',
      'imageUrl',
      'status',
      'createdAt',
      'updatedAt',
    ],
    additionalProperties: false,
  },
  CreateMerchantProductDto: {
    type: 'object',
    description:
      'POST /merchant/products payload. Ownership is derived from the JWT. ' +
      '`slug` is optional — server-derived from nameAr (unique per merchant). ' +
      'price may be null; no currency/discount/tax semantics exist.',
    properties: {
      nameAr: { type: 'string', minLength: 1, maxLength: 255 },
      slug: { type: 'string', minLength: 1, maxLength: 128 },
      descriptionAr: { type: 'string', maxLength: 5000 },
      price: { type: 'number', minimum: 0 },
      stockQuantity: { type: 'integer', minimum: 0 },
      imageUrl: { type: 'string', maxLength: 512 },
      status: { type: 'string', enum: ['active', 'suspended'] },
    },
    required: ['nameAr'],
    additionalProperties: false,
  },
  UpdateMerchantProductDto: {
    type: 'object',
    description:
      'PATCH /merchant/products/:id payload — writable whitelist only. ' +
      'merchant ownership and product id are immutable; status is a validated ' +
      'active/suspended field (transitions unconstrained by the contract).',
    properties: {
      nameAr: { type: 'string', minLength: 1, maxLength: 255 },
      slug: { type: 'string', minLength: 1, maxLength: 128 },
      descriptionAr: { type: 'string', maxLength: 5000 },
      price: { type: 'number', minimum: 0 },
      stockQuantity: { type: 'integer', minimum: 0 },
      imageUrl: { type: 'string', maxLength: 512 },
      status: { type: 'string', enum: ['active', 'suspended'] },
    },
    additionalProperties: false,
  },
  PublicMerchantRefDto: {
    type: 'object',
    description:
      'Minimal public merchant identity attached to a store product. ' +
      'No contact/verification/internal fields are exposed.',
    properties: {
      businessNameAr: { type: 'string', nullable: true },
    },
    required: ['businessNameAr'],
    additionalProperties: false,
  },
  PublicProductDto: {
    type: 'object',
    description:
      'Publicly readable merchant product (store). Only ACTIVE products are ' +
      'exposed; suspended products are excluded from lists and 404 on detail. ' +
      'No merchant-management or inventory fields are exposed.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      nameAr: { type: 'string' },
      slug: { type: 'string' },
      descriptionAr: { type: 'string', nullable: true },
      price: { type: 'number', nullable: true },
      imageUrl: { type: 'string', nullable: true },
      merchant: REF('PublicMerchantRefDto'),
    },
    required: ['id', 'nameAr', 'slug', 'descriptionAr', 'price', 'imageUrl', 'merchant'],
    additionalProperties: false,
  },

  // ---------------------------------------------------------------------------
  // KYC verification (technicians + merchants). Source: docs/07_API.md §17B.
  // Identity documents live in PRIVATE storage: responses carry metadata and
  // short-lived signed grants only, never a public URL. The owning user's
  // upload grant returns the server-generated key that must be echoed on
  // confirm; admin responses NEVER expose storage keys.
  // ---------------------------------------------------------------------------

  KycRole: { type: 'string', enum: ['technician', 'merchant'] },
  KycStatus: { type: 'string', enum: ['draft', 'pending', 'approved', 'rejected'] },
  KycDocumentType: {
    type: 'string',
    enum: ['national_id_front', 'national_id_back', 'selfie', 'commercial_register'],
  },
  KycDocumentDto: {
    type: 'object',
    description:
      'KYC document metadata (docs/07_API.md §17B). Never contains the storage ' +
      'key or a signed URL; bytes are only reachable through short-lived grants.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      type: REF('KycDocumentType'),
      mimeType: { type: 'string', enum: ['image/jpeg', 'image/png', 'image/webp'] },
      byteSize: { type: 'integer', minimum: 1 },
      confirmedAt: { type: 'string', format: 'date-time', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
    },
    required: ['id', 'type', 'mimeType', 'byteSize', 'confirmedAt', 'createdAt'],
    additionalProperties: false,
  },
  KycSubmissionDto: {
    type: 'object',
    description:
      'KYC submission (docs/07_API.md §17B). Status lifecycle: draft -> pending ' +
      '-> approved | rejected. Only one active submission (draft|pending|approved) ' +
      'exists per user+role; a rejection starts the next version.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      role: REF('KycRole'),
      status: REF('KycStatus'),
      version: { type: 'integer', minimum: 1 },
      submittedAt: { type: 'string', format: 'date-time', nullable: true },
      reviewedAt: { type: 'string', format: 'date-time', nullable: true },
      rejectionReason: { type: 'string', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
      documents: { type: 'array', items: REF('KycDocumentDto') },
    },
    required: [
      'id',
      'role',
      'status',
      'version',
      'submittedAt',
      'reviewedAt',
      'rejectionReason',
      'createdAt',
      'updatedAt',
      'documents',
    ],
    additionalProperties: false,
  },
  KycStatusDto: {
    type: 'object',
    description:
      'GET /kyc/status (docs/07_API.md §17B): latest submission for the ' +
      "caller's role (`null` before the first submission), the role's required " +
      'document types, and the document types still missing/unconfirmed.',
    properties: {
      submission: { ...REF('KycSubmissionDto'), nullable: true },
      requiredDocuments: { type: 'array', items: REF('KycDocumentType') },
      missingDocuments: { type: 'array', items: REF('KycDocumentType') },
    },
    required: ['submission', 'requiredDocuments', 'missingDocuments'],
    additionalProperties: false,
  },
  KycStatusViewDto: {
    description: 'Alias of KycStatusDto (docs/07_API.md §17B).',
    ...REF('KycStatusDto'),
  },
  KycSubmissionCreateDto: {
    type: 'object',
    description:
      'POST /kyc/submissions (docs/07_API.md §17B): the active submission is ' +
      'reused (`created: false`) or a new draft is created (`created: true`).',
    properties: {
      submission: REF('KycSubmissionDto'),
      created: { type: 'boolean' },
    },
    required: ['submission', 'created'],
    additionalProperties: false,
  },
  KycDocumentUploadUrlDto: {
    type: 'object',
    description:
      'Presigned PUT grant for a server-generated KYC storage key (docs/07_API.md ' +
      '§17B). The client PUTs the bytes to `uploadUrl` with `requiredHeaders`, ' +
      'then echoes `storageKey` to POST .../documents/confirm. The object lives ' +
      'in PRIVATE storage; no public URL exists.',
    properties: {
      submissionId: { type: 'string', format: 'uuid' },
      type: REF('KycDocumentType'),
      uploadUrl: { type: 'string' },
      storageKey: { type: 'string' },
      requiredHeaders: { type: 'object', additionalProperties: { type: 'string' } },
      expiresInSeconds: { type: 'integer', minimum: 1 },
      maxBytes: { type: 'integer', minimum: 1 },
    },
    required: [
      'submissionId',
      'type',
      'uploadUrl',
      'storageKey',
      'requiredHeaders',
      'expiresInSeconds',
      'maxBytes',
    ],
    additionalProperties: false,
  },
  KycDocumentConfirmDto: {
    type: 'object',
    description:
      'POST /kyc/submissions/:id/documents/confirm (docs/07_API.md §17B): the ' +
      'uploaded object passed size/MIME/magic-byte validation and is bound to ' +
      'the submission.',
    properties: {
      submissionId: { type: 'string', format: 'uuid' },
      document: REF('KycDocumentDto'),
    },
    required: ['submissionId', 'document'],
    additionalProperties: false,
  },
  AdminKycUserSummaryDto: {
    type: 'object',
    description:
      'Minimal owner identity attached to an admin KYC queue item (docs/07_API.md §17B).',
    properties: {
      id: { type: 'string', format: 'uuid' },
      phone: { type: 'string', nullable: true },
      email: { type: 'string', nullable: true },
    },
    required: ['id', 'phone', 'email'],
    additionalProperties: false,
  },
  AdminKycSubmissionDto: {
    type: 'object',
    description:
      'Admin KYC review-queue item (docs/07_API.md §17B). Metadata only; the ' +
      'owner summary is null when the account row is unavailable.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      userId: { type: 'string', format: 'uuid' },
      user: { ...REF('AdminKycUserSummaryDto'), nullable: true },
      role: REF('KycRole'),
      status: REF('KycStatus'),
      version: { type: 'integer', minimum: 1 },
      submittedAt: { type: 'string', format: 'date-time', nullable: true },
      reviewedAt: { type: 'string', format: 'date-time', nullable: true },
      rejectionReason: { type: 'string', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      documentCount: { type: 'integer', minimum: 0 },
    },
    required: [
      'id',
      'userId',
      'user',
      'role',
      'status',
      'version',
      'submittedAt',
      'reviewedAt',
      'rejectionReason',
      'createdAt',
      'documentCount',
    ],
    additionalProperties: false,
  },
  AdminKycSubmissionDetailDto: {
    type: 'object',
    description:
      'Admin KYC submission detail (docs/07_API.md §17B): submission + document ' +
      'metadata only. Storage keys and signed URLs are never returned here.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      userId: { type: 'string', format: 'uuid' },
      user: { ...REF('AdminKycUserSummaryDto'), nullable: true },
      role: REF('KycRole'),
      status: REF('KycStatus'),
      version: { type: 'integer', minimum: 1 },
      submittedAt: { type: 'string', format: 'date-time', nullable: true },
      reviewedAt: { type: 'string', format: 'date-time', nullable: true },
      reviewedByAdminId: { type: 'string', format: 'uuid', nullable: true },
      rejectionReason: { type: 'string', nullable: true },
      createdAt: { type: 'string', format: 'date-time' },
      updatedAt: { type: 'string', format: 'date-time' },
      documents: { type: 'array', items: REF('KycDocumentDto') },
    },
    required: [
      'id',
      'userId',
      'user',
      'role',
      'status',
      'version',
      'submittedAt',
      'reviewedAt',
      'reviewedByAdminId',
      'rejectionReason',
      'createdAt',
      'updatedAt',
      'documents',
    ],
    additionalProperties: false,
  },
  KycDocumentUrlDto: {
    type: 'object',
    description:
      'Short-lived presigned GET for one confirmed KYC document (docs/07_API.md ' +
      '§17B). Admin-only, audited; `expiresInSeconds` never exceeds 300.',
    properties: {
      documentId: { type: 'string', format: 'uuid' },
      submissionId: { type: 'string', format: 'uuid' },
      type: REF('KycDocumentType'),
      downloadUrl: { type: 'string' },
      expiresInSeconds: { type: 'integer', minimum: 1, maximum: 300 },
    },
    required: ['documentId', 'submissionId', 'type', 'downloadUrl', 'expiresInSeconds'],
    additionalProperties: false,
  },
  AdminKycDecisionDto: {
    type: 'object',
    description:
      'Admin KYC decision result (docs/07_API.md §17B). Approval also sets the ' +
      "owner's profile verificationStatus to verified; rejection sets it to " +
      'rejected and requires a reason.',
    properties: {
      id: { type: 'string', format: 'uuid' },
      status: { type: 'string', enum: ['approved', 'rejected'] },
      reviewedAt: { type: 'string', format: 'date-time' },
      reviewedByAdminId: { type: 'string', format: 'uuid' },
    },
    required: ['id', 'status', 'reviewedAt', 'reviewedByAdminId'],
    additionalProperties: false,
  },
};

/** Inline success-envelope wrapper: `{ data: <ref>, meta? }`. */
export function successEnvelope(dataRef: string): JsonObject {
  return {
    type: 'object',
    properties: {
      data: REF(dataRef),
      meta: REF('ApiMeta'),
    },
    required: ['data'],
  };
}

export { REF as schemaRef };
