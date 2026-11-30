export type RegistrationSettings = {
  closes_at: string | null;
  message: string;
  activity_deadlines: Record<string, string>;
};

export function deadlineReached(deadline: string | null | undefined, now: number) {
  return Boolean(deadline && Date.parse(deadline) <= now);
}

export function rioBrancoInput(deadline?: string | null) {
  if (!deadline) return '';
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Rio_Branco',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(new Date(deadline)).replace(' ', 'T');
}
