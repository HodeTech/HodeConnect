export const simulatorRecipients = Object.freeze(
  ["success", "bounce", "complaint", "ooto", "suppressionlist"].map(
    (name) => name + "@simulator.amazonses.com",
  ),
);
export const simulatorAddress = (address: string) =>
  simulatorRecipients.includes(address);
