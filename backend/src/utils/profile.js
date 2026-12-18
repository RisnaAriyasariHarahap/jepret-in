export function toProfile(row, user = null) {
  const premiumActive =
    row.plan_id === 'premium' &&
    row.premium_until !== null &&
    new Date(row.premium_until) > new Date()

  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    avatarUrl: row.avatar_url ?? null,
    role: row.role,
    planId: premiumActive ? 'premium' : 'free',
    premiumUntil: row.premium_until,
    isPremium: premiumActive,
    duetTrialCount: row.duet_trial_count ?? 0,
    createdAt: row.created_at ?? user?.created_at ?? null,
  }
}