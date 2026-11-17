// The Edge Functions' logger (PLAN.md section 7: none logs a phone number, code, ID, location or
// payment detail). It takes an event name and a short list of fields that can't hold personal data;
// anything else can't be passed.
export type LogFields = {
  /** A stable code, such as `phone_country_not_allowed`. */
  code?: string;
  /** Which SMS or email provider. */
  provider?: string;
  /** An HTTP status from a provider or the hook. */
  status?: number;
  /** Why a provider call failed: `timeout`, `network`, `http_402`. */
  reason?: string;
  /** The provider's id for a sent message, for tracing delivery. */
  message_id?: string;
};

export type Log = (event: string, fields?: LogFields) => void;

export const log: Log = (event, fields = {}) => {
  console.log(JSON.stringify({ event, ...fields }));
};
