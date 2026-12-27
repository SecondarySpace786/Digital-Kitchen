import { AuthShell } from "@/features/auth/AuthShell";
import { ForgotPasswordForm } from "@/features/auth/ForgotPasswordForm";

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Forgot your password?" hint="We will email you a link to choose a new one.">
      <ForgotPasswordForm />
    </AuthShell>
  );
}
