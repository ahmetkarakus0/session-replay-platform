/**
 * Web-side re-exports of `@errorreplay/shared`.
 *
 * Turbopack does not remap NodeNext-style `./x.js` → `./x.ts` imports inside
 * the linked package, so we import the `.ts` sources directly here.
 */
export {
  CUSTOM_EVENT,
  LIMITS,
  PROTOCOL_VERSION,
} from "../../../../packages/shared/src/constants";

export type {
  ConsolePayload,
  ErrorKind,
  ErrorMarkerPayload,
  ReplayEvent,
} from "../../../../packages/shared/src/events";

export type {
  AuthErrorCode,
  CreateProjectRequest,
  ErrorGroupDetail,
  ErrorGroupListItem,
  ErrorGroupListResponse,
  ErrorOccurrenceDTO,
  LoginRequest,
  Me,
  ProjectDTO,
  ProjectListResponse,
  RegisterRequest,
  SessionEventsResponse,
  SessionListItem,
  UpdateProjectRequest,
} from "../../../../packages/shared/src/api";
