import { AuthShell } from '@/components/auth-shell';
import { CreateTeamForm } from '@/components/create-team-form';
import { SignedInAs } from '@/components/signed-in-as';
import { tr } from '@/lib/i18n/tr';

export default function OnboardingPage() {
  return (
    <AuthShell title={tr.onboarding.title} description={tr.onboarding.subtitle}>
      <CreateTeamForm />
      <SignedInAs />
    </AuthShell>
  );
}
