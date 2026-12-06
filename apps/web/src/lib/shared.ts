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
  ErrorGroupDetail,
  ErrorGroupListItem,
  ErrorGroupListResponse,
  ErrorOccurrenceDTO,
  Me,
  ProjectDTO,
  SessionEventsResponse,
  SessionListItem,
} from "../../../../packages/shared/src/api";
