import { AuthShell } from "@/features/auth/AuthShell";
import { ResetPasswordForm } from "@/features/auth/ResetPasswordForm";

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Choose a new password" hint="You will be signed out on every device.">
      <ResetPasswordForm />
    </AuthShell>
  );
}
