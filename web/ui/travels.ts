export type Role = "receive" | "give";

export const travels = (role: Role, proposalId: string) => ({
  viewTransitionName: `${role}-${proposalId}`,
  viewTransitionClass: "item",
});
