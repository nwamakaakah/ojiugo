// The blog shows "coming soon" by itself until at least one article is published (not a draft).
export const isLive = (p: { data: { draft?: boolean } }) => !p.data.draft;
