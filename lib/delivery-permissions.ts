import { can, type AccessSubject } from "@/lib/access";
import { ForbiddenError } from "@/lib/errors";
import { assertFreshLogin } from "@/lib/fresh-login";

/** Managing deliveries does not by itself allow declaring money received or refunded. */
export function assertMayRecordPayment(subject: AccessSubject & { authAt?: number }, status?: string) {
  if (!status || status === "PENDING") return;
  if (status === "REFUNDED") assertFreshLogin(subject);
  if (!can(subject, status === "REFUNDED" ? "payments.refund" : "payments.process")) {
    throw new ForbiddenError("Your role cannot change this payment status.");
  }
}
