import { can, type AccessSubject } from "@/lib/access";

/** What a person may do at the till. */
export function posPermissions(subject: AccessSubject) {
  return {
    create: can(subject, "orders.create"),
    pay: can(subject, "payments.process"),
    discount: can(subject, "payments.discount"),
    refund: can(subject, "payments.refund"),
    cancel: can(subject, "orders.cancel"),
    approve: can(subject, "orders.approve"),
    customers: can(subject, "customers.view", "customers.manage", "payments.process"),
    loyalty: can(subject, "customers.loyalty", "payments.discount"),
    settings: can(subject, "settings.manage"),
  };
}
