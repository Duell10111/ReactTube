/**
 * Role colors of the live chat. They mark who speaks — the channel owner, a
 * moderator, a member — and carry the same meaning on every surface, which
 * is why they sit apart from the app's own theme colors.
 */
export const liveChatRoleColors = {
  owner: "#FFD600",
  ownerText: "#0F0F0F",
  moderator: "#5E84F1",
  member: "#2BA640",
  membershipHeader: "#0A8043",
  membershipBody: "#0F9D58",
} as const;
